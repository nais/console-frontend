import { GITHUB_ORGANIZATION, GRAPHQL_ENDPOINT, TENANT_NAME } from '$app/env/private';
import { logger } from '#lib/logger.js';
import { loginHref } from '#lib/loginReturn.js';
import { readConsoleUser } from '#lib/server/consoleSession.js';
import type { Handle, HandleFetch } from '@sveltejs/kit';

export const handleFetch: HandleFetch = async ({ event, request, fetch }) => {
	const targetGraphqlEndpoint = GRAPHQL_ENDPOINT;
	const targetGraphqlUrl = targetGraphqlEndpoint ? new URL(targetGraphqlEndpoint) : undefined;
	const requestUrl = new URL(request.url);

	if (
		targetGraphqlUrl &&
		requestUrl.pathname === targetGraphqlUrl.pathname &&
		requestUrl.origin !== targetGraphqlUrl.origin
	) {
		requestUrl.protocol = targetGraphqlUrl.protocol;
		requestUrl.hostname = targetGraphqlUrl.hostname;
		requestUrl.port = targetGraphqlUrl.port;
		request = new Request(requestUrl, request);
	}

	const cookies = event.request.headers.get('cookie');
	if (cookies && targetGraphqlUrl) {
		const outgoingUrl = new URL(request.url);
		if (
			outgoingUrl.origin === targetGraphqlUrl.origin &&
			outgoingUrl.pathname === targetGraphqlUrl.pathname
		) {
			request.headers.set('cookie', cookies);
		}
	}

	return fetch(request);
};

const publicRoutes = new Set(['/login', '/isAlive', '/isReady']);

function requiresAuthentication(routeId: string | null) {
	return routeId !== null && !publicRoutes.has(routeId);
}

async function routeRequest({ event, resolve }: Parameters<Handle>[0]) {
	if (event.url.pathname.startsWith('//')) {
		return new Response('Invalid request path', { status: 400 });
	}

	const routeId = event.route.id;
	if (requiresAuthentication(routeId)) {
		try {
			event.locals.user = await readConsoleUser(event);
		} catch (error) {
			logger.error({ err: error }, 'Unable to verify the Console session');
			return new Response('Unable to verify the session. Try again shortly.', { status: 503 });
		}

		if (!event.locals.user) {
			const { method } = event.request;
			const apiRequest = event.url.pathname === '/api' || event.url.pathname.startsWith('/api/');
			const accept = event.request.headers.get('accept') ?? '*/*';
			if (
				!apiRequest &&
				(event.isDataRequest ||
					((method === 'GET' || method === 'HEAD') &&
						(accept.includes('text/html') || accept.includes('*/*'))))
			) {
				return new Response(null, { status: 303, headers: { Location: loginHref(event.url) } });
			}
			return Response.json({ message: 'Unauthorized' }, { status: 401 });
		}
	}

	return resolve(event, { filterSerializedResponseHeaders: () => true });
}

export const handle: Handle = async ({ event, resolve }) => {
	const startTime = Date.now();

	event.locals.tenantName = TENANT_NAME || '';
	event.locals.githubOrganization = GITHUB_ORGANIZATION || '';

	const originalResponse = await routeRequest({ event, resolve });

	// Some responses (e.g. static assets) come back with immutable headers,
	// so mutating them in place throws "TypeError: immutable". Rebuild the
	// response with a fresh, mutable Headers instance before modifying it.
	const headers = new Headers(originalResponse.headers);
	const response = new Response(originalResponse.body, {
		status: originalResponse.status,
		statusText: originalResponse.statusText,
		headers
	});

	if (response.headers.get('Link')) {
		response.headers.delete('Link');
	}

	if (requiresAuthentication(event.route.id) || event.route.id === '/login') {
		response.headers.set('Cache-Control', 'private, no-store');
	}
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
	response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

	const duration = Date.now() - startTime;

	// Only log errors or slow requests
	if (response.status >= 400 || duration > 1000) {
		const logData = {
			method: event.request.method,
			url: event.url.pathname + event.url.search,
			status: response.status,
			duration,
			userAgent: event.request.headers.get('user-agent')
		};

		if (response.status >= 500) {
			logger.error(logData, 'request failed');
		} else if (response.status >= 400) {
			logger.warn(logData, 'request failed');
		} else {
			logger.info(logData, 'slow request');
		}
	}

	return response;
};
