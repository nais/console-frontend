import { dev } from '$app/env';
import { base } from '$app/paths';
import { HoudiniClient } from '$houdini';
import { fetch, subscription, type SubscriptionClient } from '$houdini/plugins';
import { handleMissingLogin } from '#lib/authentication.js';
import { updatesConnectionClosed } from '#lib/stores/update_complete.js';
import { createClient } from 'graphql-sse';

export default new HoudiniClient({
	plugins: [subscription(sseSockets), handleMissingLogin('UserInfo'), fetch(`${base}/graphql`)]
});

function sseSockets() {
	const client = createClient({
		url: `${base}/graphql`,
		onMessage: (data) => {
			if (dev) {
				console.debug('message', data);
			}
		},
		retryAttempts: 1000
	});

	return {
		subscribe(payload, handlers) {
			let vars: Record<string, unknown> | undefined;
			if (payload.variables) {
				vars = payload.variables;
			}

			const unsubscribe = client.subscribe(
				{
					query: payload.query,
					variables: vars,
					operationName: payload.operationName
				},
				{
					next: handlers.next as (value: unknown) => void,
					error: handlers.error,
					complete: () => {
						updatesConnectionClosed.set(new Date());
						handlers.complete();
					}
				}
			);

			return () => {
				unsubscribe();
			};
		}
	} as SubscriptionClient;
}
