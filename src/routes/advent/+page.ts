import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	return addPageMeta(event, { title: 'Advent calendar', pageHeaderTitle: 'Advent calendar' });
}
