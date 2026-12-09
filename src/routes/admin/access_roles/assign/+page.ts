import {
	load_TeamAccessPermissions,
	load_TeamAccessServiceAccounts,
	load_TeamAccessUsers,
	load_TenantAccessRoles
} from '$houdini';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error } from '@sveltejs/kit';
import { get } from 'svelte/store';
import { hasApproval } from '../../../team/[team]/settings/access_roles/conditions';
import type { PageLoad } from './$types';

export const load: PageLoad = async (event) => {
	const parent = await event.parent();
	const access = await load_TeamAccessPermissions({ event, blocking: true });
	const result = get(access.TeamAccessPermissions);
	const caller = get(parent.UserInfo).data?.me;
	if (
		!result.data ||
		result.errors?.length ||
		!caller ||
		!('id' in caller) ||
		caller.id !== result.data.me.id
	) {
		error(503, 'Unable to check access to tenant role assignments. Try refreshing the page.');
	}
	if (
		!hasApproval(result.data, 'iam.bindings.read') ||
		(!hasApproval(result.data, 'iam.bindings.manage') &&
			!hasApproval(result.data, 'iam.bindings.manage_admins'))
	) {
		error(403, 'You do not have access to assign tenant roles.');
	}
	const [roles, users, accounts] = await Promise.all([
		load_TenantAccessRoles({ event, blocking: true }),
		load_TeamAccessUsers({ event, blocking: true }),
		load_TeamAccessServiceAccounts({ event, blocking: true })
	]);
	return {
		...access,
		...roles,
		...users,
		...accounts,
		...(await addPageMeta(event, {
			title: 'Assign tenant roles',
			pageHeaderTitle: 'Assign tenant roles'
		}))
	};
};
