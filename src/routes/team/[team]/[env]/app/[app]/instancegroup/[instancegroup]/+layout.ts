import { load_InstanceGroupDetail } from '$houdini';
import { loadActionAccess } from '#lib/domain/access/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { get } from 'svelte/store';

export async function load(event) {
	const { team, env, app, instancegroup } = event.params;
	const detail = await load_InstanceGroupDetail({
		event,
		blocking: true,
		variables: { team, env, app }
	});
	const group = get(
		detail.InstanceGroupDetail
	).data?.team.environment.application.instanceGroups.find((item) => item.name === instancegroup);
	const sources = [
		...(group?.environmentVariables ?? []),
		...(group?.mountedFiles.filter((file) => file.error === null) ?? [])
	];
	const names = new Set(
		sources
			.filter(({ source }) => source.kind === 'SECRET' && source.name)
			.map(({ source }) => source.name)
	);
	const secretAccess = Object.fromEntries(
		await Promise.all(
			[...names].map(
				async (resourceName) =>
					[
						resourceName,
						await loadActionAccess(
							event,
							{ teamSlug: team, environmentName: env, resourceName },
							['secrets.read_values'],
							'on this secret'
						)
					] as const
			)
		)
	);
	return {
		instanceGroupName: event.params.instancegroup,
		...(await addPageMeta(event, {
			title: `${event.params.instancegroup}`
		})),
		...detail,
		secretAccess
	};
}
