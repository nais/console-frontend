import { base as consoleBase } from '$app/paths';
import {
	graphql,
	ValkeyMajorVersion,
	type ValkeyMajorVersion$options,
	ValkeyMaxMemoryPolicy,
	type ValkeyMaxMemoryPolicy$options,
	ValkeyMemory,
	type ValkeyMemory$options,
	ValkeyTier,
	type ValkeyTier$options
} from '$houdini';
import type { ResourceLabelInput } from '$houdini/graphql/inputs';
import { fail, redirect } from '@sveltejs/kit';

const mutation = graphql(`
	mutation UpdateValkey($input: UpdateValkeyInput!) {
		updateValkey(input: $input) {
			valkey {
				name
			}
		}
	}
`);

export const actions = {
	default: async (event) => {
		const { request, params } = event;
		const data = await request.formData();

		const tier = data.get('tier') as ValkeyTier$options | null;
		const memory = data.get('memory') as ValkeyMemory$options | null;
		const version = data.get('version') as ValkeyMajorVersion$options | null;
		const max_memory_policy = data.get('max_memory_policy') as ValkeyMaxMemoryPolicy$options | null;
		const notify_keyspace_events = data.get('notify_keyspace_events') as string | null;
		const databases = data.get('databases') as string | null;
		const labelsJson = data.get('labels') as string | null;
		const persistenceDisabled = data.has('persistence_disabled');

		const allProps = {
			tier,
			memory,
			version,
			max_memory_policy,
			notify_keyspace_events,
			databases,
			persistence_disabled: persistenceDisabled,
			labels: labelsJson
		};

		if (!tier || !memory) {
			return fail(400, {
				...allProps,
				success: false,
				error: 'Missing required fields'
			});
		}

		let labels: ResourceLabelInput[] | undefined = undefined;
		if (labelsJson) {
			try {
				labels = JSON.parse(labelsJson) as ResourceLabelInput[];
				if (!Array.isArray(labels)) {
					return fail(400, {
						...allProps,
						success: false,
						error: 'Labels must be an array'
					});
				}
				for (const label of labels) {
					if (typeof label.key !== 'string' || typeof label.value !== 'string') {
						return fail(400, {
							...allProps,
							success: false,
							error: 'Each label must have a string key and value'
						});
					}
				}
			} catch {
				return fail(400, {
					...allProps,
					success: false,
					error: 'Invalid labels payload'
				});
			}
		}

		const res = await mutation.mutate(
			{
				input: {
					name: params.valkey,
					environmentName: params.env,
					teamSlug: params.team,
					tier: ValkeyTier[tier as keyof typeof ValkeyTier],
					memory: ValkeyMemory[memory as keyof typeof ValkeyMemory],
					version: version ? ValkeyMajorVersion[version as keyof typeof ValkeyMajorVersion] : null,
					maxMemoryPolicy: !max_memory_policy
						? null
						: ValkeyMaxMemoryPolicy[max_memory_policy as keyof typeof ValkeyMaxMemoryPolicy],
					notifyKeyspaceEvents: notify_keyspace_events, // empty strings are always passed along to clear any previously set value
					databases: databases ? parseInt(databases, 10) : null,
					persistenceDisabled,
					labels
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
				error: 'Failed to update Valkey'
			});
		}

		return redirect(
			303,
			consoleBase + `/team/${params.team}/${params.env}/valkey/${params.valkey}`
		);
	}
};
