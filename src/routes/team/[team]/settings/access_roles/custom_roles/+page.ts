import { addPageMeta } from '#lib/utils/pageMeta.js';
import type { PageLoad } from './$types';
import { loadCustomRoles } from './loadCustomRoles';

export const load: PageLoad = async (event) => ({
	...(await loadCustomRoles(event, event.params.team)),
	...(await addPageMeta(event, {
		title: 'Custom roles',
		pageHeaderTitle: 'Team Settings',
		breadcrumbs: [{ label: 'Team Settings', href: '/team/[team]/settings' }]
	}))
});
