import { base as consoleBase } from '$app/paths';
import {
	graphql,
	ValkeyMajorVersion,
	ValkeyMaxMemoryPolicy,
	ValkeyMemory,
	ValkeyTier
} from '$houdini';
import { fail, redirect } from '@sveltejs/kit';

const mutation = graphql(`
	mutation CreateValkey($input: CreateValkeyInput!) {
		createValkey(input: $input) {
			valkey {
				name
				teamEnvironment {
					environment {
						name
					}
				}
			}
		}
	}
`);

export const actions = {
	default: async (event) => {
		const { request, params } = event;
		const data = await request.formData();

		const name = data.get('name') as string | null;
		const environment = data.get('environment') as string | null;
		const tier = data.get('tier') as string | null;
		const memory = data.get('memory') as string | null;
		const version = data.get('version') as string | null;
		const max_memory_policy = data.get('max_memory_policy') as string | null;
		const notify_keyspace_events = data.get('notify_keyspace_events') as string | null;
		const databases = data.get('databases') as string | null;
		const persistenceDisabled = data.has('persistence_disabled');

		const allProps = {
			name,
			environment,
			tier,
			memory,
			version,
			max_memory_policy,
			notify_keyspace_events,
			databases,
			persistence_disabled: persistenceDisabled
		};

		if (!name || !environment || !tier || !memory || !version) {
			return fail(400, {
				...allProps,
				success: false,
				error: 'Missing required fields'
			});
		}

		const res = await mutation.mutate(
			{
				input: {
					name: name,
					environmentName: environment,
					teamSlug: params.team,
					tier: ValkeyTier[tier as keyof typeof ValkeyTier],
					memory: ValkeyMemory[memory as keyof typeof ValkeyMemory],
					version: ValkeyMajorVersion[version as keyof typeof ValkeyMajorVersion],
					maxMemoryPolicy: !max_memory_policy
						? null
						: ValkeyMaxMemoryPolicy[max_memory_policy as keyof typeof ValkeyMaxMemoryPolicy],
					notifyKeyspaceEvents: !notify_keyspace_events ? null : notify_keyspace_events,
					databases: databases ? parseInt(databases, 10) : null,
					persistenceDisabled
				}
			},
			{ event }
		);

		if (res.errors && res.errors.length > 0) {
			return fail(400, {
				...allProps,
				success: false,
				error: res.errors[0].message
			});
		} else if (!res.data) {
			return fail(500, {
				...allProps,
				success: false,
				error: 'Failed to create Valkey'
			});
		}

		return redirect(
			303,
			consoleBase +
				`/team/${params.team}/${res.data.createValkey.valkey.teamEnvironment.environment.name}/valkey/${res.data.createValkey.valkey.name}`
		);
	}
};
