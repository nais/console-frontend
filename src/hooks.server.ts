import { GITHUB_ORGANIZATION, GRAPHQL_ENDPOINT, TENANT_NAME } from '$app/env/private';
import { logger } from '#lib/logger.js';
import { originalPathHeader, readConsoleUser, signedOutRoute } from '#lib/server/consoleSession.js';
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

const publicRoutes = new Set(['/isAlive', '/isReady']);
const resolveOptions = { filterSerializedResponseHeaders: () => true };

function canRenderLogin(event: Parameters<Handle>[0]['event']) {
	const { method, headers } = event.request;
	const accept = headers.get('accept') ?? '*/*';
	return (
		!event.isDataRequest &&
		!event.route.id?.startsWith('/api/') &&
		(method === 'GET' || method === 'HEAD') &&
		(accept.includes('text/html') || accept.includes('*/*'))
	);
}

async function routeRequest({ event, resolve }: Parameters<Handle>[0]) {
	if (event.url.pathname.startsWith('//')) {
		return new Response('Invalid request path', { status: 400 });
	}
	const route = event.route.id;
	if (route === signedOutRoute) {
		const path = event.request.headers.get(originalPathHeader);
		if (!event.isSubRequest || !path?.startsWith('/') || path.startsWith('//')) {
			return new Response('Not Found', { status: 404 });
		}
		event.locals.loginPath = path;
		return resolve(event, resolveOptions);
	}
	if (!route || publicRoutes.has(route)) return resolve(event, resolveOptions);

	try {
		event.locals.user = await readConsoleUser(event);
	} catch (error) {
		logger.error({ err: error }, 'Unable to verify the Console session');
		return new Response('Unable to verify the session. Try again shortly.', { status: 503 });
	}
	if (event.locals.user) return resolve(event, resolveOptions);
	if (!canRenderLogin(event)) {
		return Response.json({ message: 'Unauthorized', authRequired: true }, { status: 401 });
	}

	// Render the login page with SvelteKit without resolving the requested route.
	return event.fetch(signedOutRoute, {
		method: event.request.method,
		headers: {
			[originalPathHeader]: event.url.pathname + event.url.search,
			'user-agent': event.request.headers.get('user-agent') ?? 'unknown'
		}
	});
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

	if (event.route.id && !publicRoutes.has(event.route.id)) {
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
