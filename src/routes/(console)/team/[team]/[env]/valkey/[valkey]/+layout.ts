import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	if (event.route.id === '/(console)/team/[team]/[env]/valkey/[valkey]/(single)') {
		return {};
	}
	return {
		...(await addPageMeta(event, {
			breadcrumbs: [
				{
					label: event.params.valkey,
					href: '/(console)/team/[team]/[env]/valkey/[valkey]/(single)'
				}
			]
		}))
	};
}
