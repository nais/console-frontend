import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error } from '@sveltejs/kit';
import { get } from 'svelte/store';
import { loadRecipientRoleEditor } from '../../../../../team/[team]/settings/access_roles/recipientRoleEditor';
import type { PageLoad } from './$types';

export const load: PageLoad = async (event) => {
	const { UserInfo } = await event.parent();
	const caller = get(UserInfo).data?.me;
	if (!caller || !('id' in caller)) {
		error(503, 'Unable to check access to tenant role assignments. Try refreshing the page.');
	}
	return {
		...(await loadRecipientRoleEditor(event, undefined, event.params.recipientID, caller.id)),
		...(await addPageMeta(event, {
			title: 'Edit tenant role assignments',
			pageHeaderTitle: 'Edit tenant roles'
		}))
	};
};
