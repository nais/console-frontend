import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error } from '@sveltejs/kit';
import { get } from 'svelte/store';
import { loadRecipientRoleEditor } from '../../../recipientRoleEditor';
import type { PageLoad } from './$types';

export const load: PageLoad = async (event) => {
	const { team, recipientID } = event.params;
	const { UserInfo } = await event.parent();
	const caller = get(UserInfo).data?.me;
	if (!caller || !('id' in caller)) {
		error(503, 'Unable to check access to team role assignments. Try refreshing the page.');
	}
	return {
		...(await loadRecipientRoleEditor(event, team, recipientID, caller.id)),
		...(await addPageMeta(event, {
			title: 'Edit role assignments',
			pageHeaderTitle: 'Edit roles',
			breadcrumbs: [
				{ label: 'Team Settings', href: '/team/[team]/settings' },
				{ label: 'Access', href: '/team/[team]/settings/access_roles' }
			]
		}))
	};
};
