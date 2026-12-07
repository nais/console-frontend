import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	if (event.route.id === '/(console)/team/[team]/[env]/postgres/[postgres]/(single)') {
		return {};
	}

	return {
		...(await addPageMeta(event, {
			breadcrumbs: [
				{
					label: event.params.postgres,
					href: '/(console)/team/[team]/[env]/postgres/[postgres]/(single)'
				}
			]
		}))
	};
}
