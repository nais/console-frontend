import { GITHUB_ORGANIZATION, GRAPHQL_ENDPOINT, TENANT_NAME } from '$app/env/private';
import { logger } from '#lib/logger.js';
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

export const handle: Handle = async ({ event, resolve }) => {
	const startTime = Date.now();

	event.locals.tenantName = TENANT_NAME || '';
	event.locals.githubOrganization = GITHUB_ORGANIZATION || '';

	const originalResponse = event.url.pathname.startsWith('//')
		? new Response('Invalid request path', { status: 400 })
		: await resolve(event, {
				filterSerializedResponseHeaders: () => true
			});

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
