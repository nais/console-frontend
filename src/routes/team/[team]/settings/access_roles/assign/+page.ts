import {
	load_TeamAccessPermissions,
	load_TeamAccessRoles,
	load_TeamAccessTeamServiceAccounts,
	load_TeamAccessUsers
} from '$houdini';
import { error } from '@sveltejs/kit';
import { get } from 'svelte/store';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { hasApproval } from '../conditions';

export async function load(event) {
	const parent = await event.parent();
	const permissions = await load_TeamAccessPermissions({
		event,
		variables: { team: event.params.team },
		blocking: true
	});
	const access = get(permissions.TeamAccessPermissions);
	const caller = get(parent.UserInfo).data?.me;
	if (access.errors?.length || !access.data || !caller || !('id' in caller)) {
		error(503, 'Unable to check access to team role assignments. Try refreshing the page.');
	}
	if (access.data.me.id !== caller.id) {
		error(503, 'Your session has changed. Refresh the page to check access.');
	}
	if (
		!hasApproval(access.data, 'iam.bindings.read') ||
		(!hasApproval(access.data, 'iam.bindings.manage') &&
			!hasApproval(access.data, 'iam.bindings.manage_admins'))
	) {
		error(403, 'You do not have access to assign roles for this team.');
	}
	const [roles, users, accounts] = await Promise.all([
		load_TeamAccessRoles({ event, variables: { team: event.params.team }, blocking: true }),
		load_TeamAccessUsers({ event, blocking: true }),
		load_TeamAccessTeamServiceAccounts({
			event,
			variables: { team: event.params.team },
			blocking: true
		})
	]);
	return {
		...permissions,
		...roles,
		...users,
		...accounts,
		...(await addPageMeta(event, {
			title: 'Assign roles',
			pageHeaderTitle: 'Assign roles',
			breadcrumbs: [
				{ label: 'Team Settings', href: '/team/[team]/settings' },
				{ label: 'Access Roles', href: '/team/[team]/settings/access_roles' }
			]
		}))
	};
}
