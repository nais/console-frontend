import { dev } from '$app/env';
import { GRAPHQL_ENDPOINT } from '$app/env/private';
import type { RequestEvent } from '@sveltejs/kit';
import ConsoleViewer from './consoleViewer.gql?raw';

type SessionResult =
	| { user: { id: string } | null }
	| {
			failure:
				| 'timeout'
				| 'fetch_failed'
				| 'upstream_http'
				| 'invalid_response'
				| 'graphql_errors'
				| 'missing_identity';
	  };

export async function readConsoleUser(event: RequestEvent): Promise<SessionResult> {
	if (!dev && !event.request.headers.get('cookie')) return { user: null };

	const timeout = AbortSignal.timeout(2000);
	const signal = AbortSignal.any([event.request.signal, timeout]);
	let response: Response;
	try {
		response = await event.fetch(GRAPHQL_ENDPOINT || 'http://localhost:3000/graphql', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ query: ConsoleViewer, operationName: 'ConsoleViewer' }),
			signal,
			redirect: 'error'
		});
	} catch (error) {
		return {
			failure: timeout.aborted && error === timeout.reason ? 'timeout' : 'fetch_failed'
		};
	}

	if (response.status === 401) {
		await response.body?.cancel();
		return { user: null };
	}
	if (!response.ok) {
		await response.body?.cancel();
		return { failure: 'upstream_http' };
	}

	let result: {
		data?: { me?: { __typename: string; id?: string } };
		errors?: { message?: string; extensions?: { code?: string } }[];
	};
	try {
		result = await response.json();
	} catch (error) {
		return {
			failure: timeout.aborted && error === timeout.reason ? 'timeout' : 'invalid_response'
		};
	}

	if (result.errors?.length) {
		if (
			result.errors.every(
				(error) => error.message === 'Unauthorized' || error.extensions?.code === 'UNAUTHENTICATED'
			)
		) {
			return { user: null };
		}
		return { failure: 'graphql_errors' };
	}

	const user = result.data?.me;
	if (user?.__typename === 'User' && typeof user.id === 'string' && user.id) {
		return { user: { id: user.id } };
	}
	if (user?.__typename === 'ServiceAccount') return { user: null };
	return { failure: 'missing_identity' };
}
