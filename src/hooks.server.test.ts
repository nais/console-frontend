import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { environment, logger } = vi.hoisted(() => ({
	environment: { dev: false },
	logger: {
		error: vi.fn(),
		info: vi.fn(),
		warn: vi.fn()
	}
}));

vi.mock('$app/env/private', () => ({
	GITHUB_ORGANIZATION: 'nais',
	GRAPHQL_ENDPOINT: 'http://api.example.com/graphql',
	TENANT_NAME: 'tenant'
}));
vi.mock('$app/env', () => environment);
vi.mock('#lib/logger.js', () => ({ logger }));

import { handle, handleError, handleFetch } from './hooks.server';

function handleFetchEvent(url: string, cookie?: string) {
	return {
		event: {
			request: new Request('https://console.example.com', {
				headers: cookie ? { cookie } : undefined
			})
		},
		request: new Request(url),
		fetch: vi.fn(async (request: Request) => new Response(request.url))
	} as unknown as Parameters<typeof handleFetch>[0];
}

function handleEvent(
	status = 200,
	headers?: HeadersInit,
	path = '/team/nais?tab=apps',
	options: {
		route?: string;
		method?: string;
		cookie?: string;
		isDataRequest?: boolean;
		accept?: string;
		authorization?: string;
		body?: string;
	} = {}
) {
	const url = new URL(`https://console.example.com${path}`);
	const requestHeaders = new Headers({ 'user-agent': 'test-agent' });
	if (options.cookie) requestHeaders.set('cookie', options.cookie);
	if (options.accept) requestHeaders.set('accept', options.accept);
	if (options.authorization) requestHeaders.set('authorization', options.authorization);
	const event = {
		fetch: vi.fn<typeof fetch>(),
		locals: {},
		route: { id: options.route ?? null },
		isDataRequest: options.isDataRequest ?? false,
		request: new Request(url, {
			method: options.method,
			headers: requestHeaders,
			body: options.body
		}),
		url
	};
	const resolve = vi.fn(async () => new Response(null, { status, headers }));

	return {
		event: event as unknown as Parameters<typeof handle>[0]['event'],
		resolve: resolve as unknown as Parameters<typeof handle>[0]['resolve']
	};
}

describe('handleFetch', () => {
	it('rewrites GraphQL requests and forwards the incoming cookie', async () => {
		const input = handleFetchEvent('https://console.example.com/graphql', 'session=abc');

		await handleFetch(input);

		expect(input.fetch).toHaveBeenCalledOnce();
		const request = vi.mocked(input.fetch).mock.calls[0][0] as Request;
		expect(request.url).toBe('http://api.example.com/graphql');
		expect(request.headers.get('cookie')).toBe('session=abc');
	});

	it('does not rewrite or add cookies to unrelated requests', async () => {
		const input = handleFetchEvent('https://assets.example.com/app.js', 'session=abc');

		await handleFetch(input);

		const request = vi.mocked(input.fetch).mock.calls[0][0] as Request;
		expect(request.url).toBe('https://assets.example.com/app.js');
		expect(request.headers.has('cookie')).toBe(false);
	});
});

describe('handle', () => {
	beforeEach(() => {
		vi.spyOn(performance, 'now').mockReturnValue(1_000);
	});

	afterEach(() => {
		environment.dev = false;
		vi.restoreAllMocks();
		vi.clearAllMocks();
	});

	it('rejects protocol-relative paths before routing and logs the rejection', async () => {
		const input = handleEvent(200, undefined, '//untrusted.example/team/nais');

		const response = await handle(input);

		expect(response.status).toBe(400);
		expect(await response.text()).toBe('Invalid request path');
		expect(input.resolve).not.toHaveBeenCalled();
		expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
		expect(logger.warn).toHaveBeenCalledWith(
			expect.objectContaining({
				status: 400,
				routeId: null
			}),
			'request failed'
		);
	});

	it('allows double slashes in query parameters on ordinary paths', async () => {
		const input = handleEvent(200, undefined, '/team/nais?returnTo=//untrusted.example');

		const response = await handle(input);

		expect(response.status).toBe(200);
		expect(input.resolve).toHaveBeenCalledOnce();
	});

	it.each([
		{ path: '/', route: '/(console)' },
		{ path: '/team/nais?tab=apps', route: '/(console)/team/[team]' },
		{ path: '/future-page?tab=apps', route: '/future-page' }
	])('redirects signed-out $path before resolving any protected loads', async ({ path, route }) => {
		const input = handleEvent(200, undefined, path, { route });

		const response = await handle(input);

		expect(response.status).toBe(303);
		const location = new URL(response.headers.get('Location') ?? '', input.event.url);
		expect(location.pathname).toBe('/login');
		expect(location.searchParams.get('returnTo')).toBe(path);
		expect(response.headers.get('Cache-Control')).toBe('private, no-store');
		expect(input.resolve).not.toHaveBeenCalled();
		expect(input.event.fetch).not.toHaveBeenCalled();
	});

	it('redirects an expired session during data navigation without running protected loads', async () => {
		const input = handleEvent(200, undefined, '/', {
			route: '/(console)',
			cookie: 'session=expired',
			isDataRequest: true
		});
		vi.mocked(input.event.fetch).mockResolvedValue(
			Response.json({ errors: [{ message: 'Unauthorized' }] })
		);

		const response = await handle(input);

		expect(response.status).toBe(303);
		expect(input.resolve).not.toHaveBeenCalled();
		expect(input.event.fetch).toHaveBeenCalledOnce();
	});

	it('resolves protected routes only after verifying a human user', async () => {
		const input = handleEvent(200, { 'Cache-Control': 'public, max-age=3600' }, '/', {
			route: '/(console)',
			cookie: 'session=abc'
		});
		vi.mocked(input.event.fetch).mockResolvedValue(
			Response.json({ data: { me: { __typename: 'User', id: 'user-id' } } })
		);

		const response = await handle(input);
		expect(response.status).toBe(200);
		expect(response.headers.get('Cache-Control')).toBe('private, no-store');
		expect(input.event.locals.user).toEqual({ id: 'user-id' });
		expect(input.resolve).toHaveBeenCalledOnce();
	});

	it.each([
		{ path: '/api/send-feedback', route: '/(console)/api/send-feedback', method: 'POST' },
		{ path: '/api/theme', route: '/(console)/api/theme', method: 'GET' },
		{ path: '/api/future', route: '/api/future', method: 'GET' },
		{ path: '/future-action', route: '/future-action', method: 'POST' }
	])('rejects protected $method $path without running the endpoint or action', async (options) => {
		const input = handleEvent(200, undefined, options.path, options);
		const response = await handle(input);
		expect(response.status).toBe(401);
		expect(await response.json()).toEqual({ message: 'Unauthorized' });
		expect(response.headers.get('Cache-Control')).toBe('private, no-store');
		expect(response.headers.has('Location')).toBe(false);
		expect(input.resolve).not.toHaveBeenCalled();
	});

	it('returns 401 to a JSON client requesting a protected page', async () => {
		const input = handleEvent(200, undefined, '/', {
			route: '/(console)',
			accept: 'application/json'
		});
		expect((await handle(input)).status).toBe(401);
		expect(input.resolve).not.toHaveBeenCalled();
	});

	it.each(['/login', '/isAlive', '/isReady'])('resolves %s without auth', async (route) => {
		const input = handleEvent(200, undefined, route, { route });
		expect((await handle(input)).status).toBe(200);
		expect(input.resolve).toHaveBeenCalledOnce();
		expect(input.event.fetch).not.toHaveBeenCalled();
	});

	it('leaves unknown routes as 404s without verifying a session', async () => {
		const input = handleEvent(404, undefined, '/unknown', { cookie: 'session=abc' });
		expect((await handle(input)).status).toBe(404);
		expect(input.resolve).toHaveBeenCalledOnce();
		expect(input.event.fetch).not.toHaveBeenCalled();
	});

	it.each([
		{ name: 'HTTP 401', reply: () => new Response(null, { status: 401 }) },
		{
			name: 'GraphQL unauthenticated code',
			reply: () => Response.json({ errors: [{ extensions: { code: 'UNAUTHENTICATED' } }] })
		},
		{
			name: 'service account',
			reply: () => Response.json({ data: { me: { __typename: 'ServiceAccount' } } })
		}
	])('rejects an invalid session ($name) without protected queries', async ({ reply }) => {
		const input = handleEvent(200, undefined, '/', {
			route: '/(console)',
			cookie: 'session=invalid'
		});
		vi.mocked(input.event.fetch).mockResolvedValue(reply());
		expect((await handle(input)).status).toBe(303);
		expect(input.resolve).not.toHaveBeenCalled();
		expect(input.event.fetch).toHaveBeenCalledExactlyOnceWith(
			'http://api.example.com/graphql',
			expect.objectContaining({
				method: 'POST',
				body: expect.stringContaining('"operationName":"ConsoleViewer"'),
				redirect: 'error',
				signal: expect.any(AbortSignal)
			})
		);
	});

	const lookupTimeout = new DOMException('Private timeout detail', 'TimeoutError');

	it.each([
		{
			name: 'HTTP 503',
			failure: 'upstream_http',
			reply: () => new Response(null, { status: 503 })
		},
		{
			name: 'unexpected HTTP 403',
			failure: 'upstream_http',
			reply: () => new Response(null, { status: 403 })
		},
		{
			name: 'invalid JSON',
			failure: 'invalid_response',
			reply: () => new Response('synthetic-sensitive-upstream-body')
		},
		{
			name: 'missing identity',
			failure: 'missing_identity',
			reply: () => Response.json({ data: { me: null } })
		},
		{
			name: 'mixed GraphQL errors',
			failure: 'graphql_errors',
			reply: () =>
				Response.json({
					errors: [{ message: 'Unauthorized' }, { message: 'Database unavailable' }]
				})
		},
		{
			name: 'network failure',
			failure: 'fetch_failed',
			reply: () => Promise.reject(new TypeError('fetch failed'))
		},
		{
			name: 'unrelated timeout exception',
			failure: 'fetch_failed',
			reply: () => Promise.reject(new DOMException('Unrelated timeout', 'TimeoutError'))
		},
		{
			name: 'session lookup deadline',
			failure: 'timeout',
			reply: () => Promise.reject(lookupTimeout),
			timeoutReason: lookupTimeout
		},
		{
			name: 'unexpected malformed session envelope',
			failure: 'unexpected',
			reply: () => Response.json(null)
		}
	])('reports $name as a session failure, not a signed-out session', async (testCase) => {
		const { reply, failure } = testCase;
		const input = handleEvent(200, undefined, '/future-page', {
			route: '/future-page',
			cookie: 'session=abc'
		});
		const clock = vi.mocked(performance.now);
		if ('timeoutReason' in testCase) {
			vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort(testCase.timeoutReason));
		}
		vi.mocked(input.event.fetch).mockImplementation(async () => {
			clock.mockReturnValue(1_042);
			return reply();
		});
		const response = await handle(input);
		expect(response.status).toBe(503);
		expect(response.headers.has('Location')).toBe(false);
		expect(response.headers.get('Cache-Control')).toBe('private, no-store');
		expect(await response.text()).toBe('Unable to verify the session. Try again shortly.');
		expect(input.resolve).not.toHaveBeenCalled();
		expect(logger.error).toHaveBeenCalledExactlyOnceWith(
			{
				event: 'session_verification_failed',
				routeId: '/future-page',
				method: 'GET',
				status: 503,
				timeToErrorMs: 42,
				failure
			},
			'Unable to verify the Console session'
		);
	});

	it('does not share authenticated identity with a simultaneous rejected request', async () => {
		const authenticated = handleEvent(200, undefined, '/', {
			route: '/(console)',
			cookie: 'session=abc'
		});
		const expired = handleEvent(200, undefined, '/', {
			route: '/(console)',
			cookie: 'session=expired'
		});
		vi.mocked(authenticated.event.fetch).mockResolvedValue(
			Response.json({ data: { me: { __typename: 'User', id: 'user-id' } } })
		);
		vi.mocked(expired.event.fetch).mockResolvedValue(new Response(null, { status: 401 }));

		const responses = await Promise.all([handle(authenticated), handle(expired)]);
		expect(responses.map(({ status }) => status)).toEqual([200, 303]);
		expect(authenticated.event.locals.user).toEqual({ id: 'user-id' });
		expect(expired.event.locals.user).toBeNull();
		expect(expired.resolve).not.toHaveBeenCalled();
	});

	it('sets locals and security headers while removing Link', async () => {
		const input = handleEvent(200, { Link: '</app.js>; rel=preload' });

		const response = await handle(input);

		expect(input.event.locals).toEqual({
			githubOrganization: 'nais',
			tenantName: 'tenant',
			requestStartedAt: 1_000
		});
		expect(input.resolve).toHaveBeenCalledWith(
			input.event,
			expect.objectContaining({ filterSerializedResponseHeaders: expect.any(Function) })
		);
		const options = vi.mocked(input.resolve).mock.calls[0][1];
		expect(options?.filterSerializedResponseHeaders?.('x-test', 'value')).toBe(true);
		expect(response.headers.get('Link')).toBeNull();
		expect(response.headers.get('X-Frame-Options')).toBe('DENY');
		expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
		expect(response.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
		expect(response.headers.get('Permissions-Policy')).toBe(
			'camera=(), microphone=(), geolocation=()'
		);
	});

	it('preserves an immutable response while applying security headers', async () => {
		const originalResponse = await fetch('data:text/plain,immutable%20response%20body');
		expect(() => originalResponse.headers.set('X-Test', 'value')).toThrow(TypeError);
		const input = handleEvent();
		vi.mocked(input.resolve).mockResolvedValue(originalResponse);

		const response = await handle(input);

		expect(response.status).toBe(originalResponse.status);
		expect(response.statusText).toBe(originalResponse.statusText);
		expect(response.headers.get('Content-Type')).toBe(originalResponse.headers.get('Content-Type'));
		expect(await response.text()).toBe('immutable response body');
		expect(response.headers.get('X-Frame-Options')).toBe('DENY');
		expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
		expect(response.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
		expect(response.headers.get('Permissions-Policy')).toBe(
			'camera=(), microphone=(), geolocation=()'
		);
		expect(originalResponse.headers.has('X-Frame-Options')).toBe(false);
	});

	it.each([
		{ status: 404, method: 'warn' },
		{ status: 500, method: 'error' }
	] as const)('logs $status responses with logger.$method', async ({ status, method }) => {
		const input = handleEvent(status);

		await handle(input);

		expect(logger[method]).toHaveBeenCalledExactlyOnceWith(
			{
				duration: 0,
				method: 'GET',
				status,
				routeId: null
			},
			'request failed'
		);
	});

	it.each([
		{ status: 500, isDataRequest: false },
		{ status: 200, isDataRequest: true }
	])(
		'logs an unexpected error once for HTTP $status without reading exception details',
		async ({ status, isDataRequest }) => {
			const routeId = '/(console)/team/[team]';
			const input = handleEvent(status, undefined, '/team/private-team?filter=private-query', {
				route: routeId,
				method: 'POST',
				isDataRequest,
				cookie: 'session=private-cookie',
				authorization: 'Bearer private-token',
				body: 'private-body'
			});
			vi.mocked(input.event.fetch).mockResolvedValue(
				Response.json({ data: { me: { __typename: 'User', id: 'private-user' } } })
			);
			const stack = vi.fn(() => 'private-stack');
			const error = Object.assign(
				new TypeError('private-message', { cause: new Error('private-cause') }),
				{ name: 'private-name', extra: 'private-extra' }
			);
			Object.defineProperty(error, 'stack', { get: stack });
			vi.mocked(input.resolve).mockImplementation(async (event) => {
				vi.mocked(performance.now).mockReturnValue(2_250);
				await handleError({ error, event, status: 500, message: 'Internal Error' });
				vi.mocked(performance.now).mockReturnValue(3_000);
				return new Response('Internal Error', { status });
			});

			const response = await handle(input);

			expect(response.status).toBe(status);
			expect(response.headers.get('Cache-Control')).toBe('private, no-store');
			expect(await response.text()).toBe('Internal Error');
			expect(stack).not.toHaveBeenCalled();
			expect(logger.info).not.toHaveBeenCalled();
			expect(logger.error).toHaveBeenCalledExactlyOnceWith(
				{
					event: 'unexpected_server_error',
					routeId,
					method: 'POST',
					status: 500,
					timeToErrorMs: 1_250,
					errorType: 'TypeError'
				},
				'Unexpected server error'
			);
		}
	);

	it.each([400, 404])('does not add an unexpected-error log for a Kit %i', async (status) => {
		const input = handleEvent(status);
		vi.mocked(input.resolve).mockImplementation(async (event) => {
			await handleError({
				error: new Error('private-message'),
				event,
				status,
				message: 'Client error'
			});
			return new Response(null, { status });
		});

		const response = await handle(input);

		expect(response.status).toBe(status);
		expect(logger.error).not.toHaveBeenCalled();
		expect(logger.warn).toHaveBeenCalledOnce();
	});

	it('does not classify a thrown object that imitates an Error', async () => {
		const { event } = handleEvent();
		const error = new Proxy(Object.create(TypeError.prototype), {
			get: () => {
				throw new Error('Unexpected read');
			},
			getPrototypeOf: () => {
				throw new Error('Unexpected prototype read');
			}
		});

		await handleError({ error, event, status: 500, message: 'Internal Error' });

		expect(logger.error).toHaveBeenCalledExactlyOnceWith(
			{ event: 'unexpected_server_error', routeId: null, method: 'GET', status: 500 },
			'Unexpected server error'
		);
	});

	it('includes local stack frames in development without returning exception details', async () => {
		environment.dev = true;
		const { event } = handleEvent();
		const error = new ReferenceError('private-message');
		error.stack = 'ReferenceError: private-message\n    at syntheticLoad (load.ts:1:1)';

		expect(
			await handleError({ error, event, status: 500, message: 'Internal Error' })
		).toBeUndefined();
		expect(logger.error).toHaveBeenCalledExactlyOnceWith(
			{
				event: 'unexpected_server_error',
				routeId: null,
				method: 'GET',
				status: 500,
				errorType: 'ReferenceError',
				stack: '    at syntheticLoad (load.ts:1:1)'
			},
			'Unexpected server error'
		);
	});

	it('logs successful requests that take longer than one second', async () => {
		vi.mocked(performance.now).mockReturnValueOnce(1_000).mockReturnValueOnce(2_001);
		const input = handleEvent(200, undefined, '/login', { route: '/login', isDataRequest: true });

		await handle(input);

		expect(logger.info).toHaveBeenCalledWith(
			expect.objectContaining({ duration: 1_001, status: 200 }),
			'slow request'
		);
	});
});
