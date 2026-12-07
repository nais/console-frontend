import { dev } from '$app/env';
import { GRAPHQL_ENDPOINT } from '$app/env/private';
import type { RequestEvent } from '@sveltejs/kit';
import ConsoleViewer from './consoleViewer.gql?raw';

export const signedOutRoute = '/__signed-out';
export const originalPathHeader = 'x-console-original-path';

export async function readConsoleUser(event: RequestEvent): Promise<App.Locals['user']> {
	if (!dev && !event.request.headers.get('cookie')) return null;

	const response = await event.fetch(GRAPHQL_ENDPOINT || 'http://localhost:3000/graphql', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ query: ConsoleViewer, operationName: 'ConsoleViewer' }),
		signal: AbortSignal.any([event.request.signal, AbortSignal.timeout(2000)]),
		redirect: 'error'
	});

	if (response.status === 401) {
		await response.body?.cancel();
		return null;
	}
	if (!response.ok) {
		await response.body?.cancel();
		throw new Error(`Session lookup failed with status ${response.status}`);
	}

	const result: {
		data?: { me?: { __typename: string; id?: string } };
		errors?: { message?: string; extensions?: { code?: string } }[];
	} = await response.json();

	if (result.errors?.length) {
		if (
			result.errors.every(
				(error) => error.message === 'Unauthorized' || error.extensions?.code === 'UNAUTHENTICATED'
			)
		) {
			return null;
		}
		throw new Error('Session lookup returned GraphQL errors');
	}

	const user = result.data?.me;
	if (user?.__typename === 'User' && typeof user.id === 'string' && user.id) return { id: user.id };
	if (user?.__typename === 'ServiceAccount') return null;
	throw new Error('Session lookup did not return an identity');
}
