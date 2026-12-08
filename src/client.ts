import { browser, dev } from '$app/env';
import { HoudiniClient } from '$houdini';
import { fetch, subscription, type SubscriptionClient } from '$houdini/plugins';
import type { ObserveParams } from 'houdini/runtime/client';
import type { DocumentArtifact, GraphQLObject, GraphQLVariables } from 'houdini/runtime/types';
import { handleMissingLogin } from '#lib/authentication.js';
import { updatesConnectionClosed } from '#lib/stores/update_complete.js';
import { createClient } from 'graphql-sse';

class ConsoleClient extends HoudiniClient {
	override observe<Data extends GraphQLObject, Input extends GraphQLVariables | undefined>(
		params: ObserveParams<Data, DocumentArtifact, Input>
	) {
		return super.observe<Data, Input>(
			!browser && 'dedupe' in params.artifact
				? {
						...params,
						artifact: {
							...params.artifact,
							dedupe: { cancel: 'last', match: 'None' }
						}
					}
				: params
		);
	}
}

export default new ConsoleClient({
	plugins: [subscription(sseSockets), handleMissingLogin('UserInfo'), fetch('/graphql')]
});

function sseSockets() {
	const client = createClient({
		url: '/graphql',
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
