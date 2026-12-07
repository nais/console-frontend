import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	return {
		...(await addPageMeta(event, {
			breadcrumbs: [
				{
					label: 'Buckets',
					href: '/(console)/team/[team]/buckets'
				}
			]
		}))
	};
}
