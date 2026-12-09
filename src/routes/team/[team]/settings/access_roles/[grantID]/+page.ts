import { addPageMeta } from '#lib/utils/pageMeta.js';
import { loadTeamGrant } from '../teamGrant';
import type { PageLoad } from './$types';

export const load: PageLoad = async (event) => ({
	...(await loadTeamGrant(event, event.params.team, event.params.grantID)),
	...(await addPageMeta(event, {
		title: 'Assignment details',
		pageHeaderTitle: 'Assignment details',
		breadcrumbs: [
			{ label: 'Team Settings', href: '/team/[team]/settings' },
			{ label: 'Access', href: '/team/[team]/settings/access_roles' }
		]
	}))
});
