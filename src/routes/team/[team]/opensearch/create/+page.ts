import { load_CreateOpenSearchEnvironments } from '$houdini';
import {
	creationPermissions,
	requireCreationAvailability
} from '#lib/domain/persistence/creationAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	await requireCreationAvailability(event, event.params.team, creationPermissions.openSearch);

	return {
		...(await addPageMeta(event, {
			title: 'Create ',
			breadcrumbs: [
				{
					label: 'OpenSearch Instances',
					href: `/team/[team]/opensearch`
				}
			]
		})),
		...(await load_CreateOpenSearchEnvironments({ event, variables: { slug: event.params.team } }))
	};
}
