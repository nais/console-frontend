import { load_CreateValkeyEnvironments } from '$houdini';
import {
	creationPermissions,
	requireCreationAvailability
} from '#lib/domain/persistence/creationAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	await requireCreationAvailability(event, event.params.team, creationPermissions.valkey);

	return {
		...(await addPageMeta(event, {
			title: 'Create',
			breadcrumbs: [
				{
					label: 'Valkey Instances',
					href: `/team/[team]/valkey`
				}
			]
		})),
		...(await load_CreateValkeyEnvironments({ event, variables: { slug: event.params.team } }))
	};
}
