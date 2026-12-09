import { addPageMeta } from '#lib/utils/pageMeta.js';
import { loadCustomRoles } from '../../../team/[team]/settings/access_roles/custom_roles/loadCustomRoles';
import type { PageLoad } from './$types';

export const load: PageLoad = async (event) => ({
	...(await loadCustomRoles(event)),
	...(await addPageMeta(event, { title: 'Custom roles', pageHeaderTitle: 'Tenant access roles' }))
});
