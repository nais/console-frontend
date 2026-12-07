import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	if (event.route.id === '/(console)/team/[team]/[env]/opensearch/[opensearch]/(single)') {
		return {};
	}
	return {
		...(await addPageMeta(event, {
			breadcrumbs: [
				{
					label: event.params.opensearch,
					href: '/(console)/team/[team]/[env]/opensearch/[opensearch]/(single)'
				}
			]
		}))
	};
}
