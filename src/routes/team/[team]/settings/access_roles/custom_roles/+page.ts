import {
	load_TeamAccessPermissions,
	load_TeamCustomRole,
	load_TeamCustomRoleAccess,
	load_TeamCustomRoleCatalogue,
	load_TeamCustomRolePermissionCatalogue
} from '$houdini';
import { ViewerAccessDecision } from '$houdini/graphql/enums';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error } from '@sveltejs/kit';
import { get } from 'svelte/store';
import { hasApproval } from '../conditions';
import { isTeamCustomRole, readCatalogue, roleSelection } from './customRoles';
import type { PageLoad } from './$types';

export const load: PageLoad = async (event) => {
	const team = event.params.team;
	const selection = roleSelection(event.url);
	const access = await load_TeamAccessPermissions({ event, variables: { team }, blocking: true });
	const accessResult = get(access.TeamAccessPermissions);
	if (accessResult.errors?.length || !accessResult.data) {
		error(502, 'Unable to check access to custom roles. Try refreshing the page.');
	}
	if (!hasApproval(accessResult.data, 'iam.bindings.read')) {
		error(403, 'You do not have access to view custom roles for this team.');
	}

	const meta = await addPageMeta(event, {
		title: 'Custom roles',
		pageHeaderTitle: 'Team Settings',
		breadcrumbs: [{ label: 'Team Settings', href: '/team/[team]/settings' }]
	});

	if (selection.mode === 'list') {
		const roles = await readCatalogue(async (after) => {
			const { TeamCustomRoleCatalogue } = await load_TeamCustomRoleCatalogue({
				event,
				variables: { team, after },
				blocking: true
			});
			const result = get(TeamCustomRoleCatalogue);
			if (!result.errors?.length) return result.data?.accessRoles;
		}, 'Unable to load custom roles. Try refreshing the page.');
		return {
			...meta,
			mode: selection.mode,
			roles: roles.filter((role) => isTeamCustomRole(role, team))
		};
	}

	const loadPermissions = async () => {
		const permissions = await readCatalogue(async (after) => {
			const { TeamCustomRolePermissionCatalogue } = await load_TeamCustomRolePermissionCatalogue({
				event,
				variables: { after },
				blocking: true
			});
			const result = get(TeamCustomRolePermissionCatalogue);
			if (!result.errors?.length) return result.data?.accessPermissions;
		}, 'Unable to load the permission catalogue. Try refreshing the page.');
		return permissions.filter((permission) => permission.teamScope && permission.customRoleAllowed);
	};

	if (selection.mode === 'create') {
		return { ...meta, mode: selection.mode, permissions: await loadPermissions() };
	}

	const { TeamCustomRole } = await load_TeamCustomRole({
		event,
		variables: { id: selection.id },
		blocking: true
	});
	const result = get(TeamCustomRole);
	if (!result.data && !result.errors?.length) {
		error(502, 'Unable to load the custom role. Try refreshing the page.');
	}
	const role = result.data?.node;
	if (role?.__typename !== 'AccessRole' || !isTeamCustomRole(role, team)) {
		error(404, 'This custom role was not found on this team.');
	}

	const { TeamCustomRoleAccess } = await load_TeamCustomRoleAccess({
		event,
		variables: { team, name: role.name },
		blocking: true
	});
	const roleAccess = get(TeamCustomRoleAccess);
	if (roleAccess.errors?.length || !roleAccess.data) {
		error(502, 'Unable to check access to manage this role. Try refreshing the page.');
	}
	const approved = (permission: string) =>
		roleAccess.data?.viewerAccess.some(
			(check) =>
				check.permission === permission &&
				check.allowed &&
				check.decision === ViewerAccessDecision.ALLOWED
		) ?? false;
	const canDelete = approved('iam.roles.delete');
	if (selection.mode === 'delete') {
		if (!canDelete) error(403, 'You do not have permission to delete this role.');
		return { ...meta, mode: selection.mode, role };
	}
	const canUpdate = approved('iam.roles.update');
	return {
		...meta,
		mode: selection.mode,
		role,
		canUpdate,
		canDelete,
		permissions: canUpdate ? await loadPermissions() : []
	};
};
