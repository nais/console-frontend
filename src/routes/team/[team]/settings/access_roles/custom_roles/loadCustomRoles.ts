import {
	load_TeamAccessPermissions,
	load_TeamCustomRole,
	load_TeamCustomRoleAccess,
	load_TeamCustomRoleCatalogue,
	load_TeamCustomRolePermissionCatalogue
} from '$houdini';
import { ViewerAccessDecision } from '$houdini/graphql/enums';
import {
	creationPermissions,
	loadCreationAvailability,
	requireCreationAvailability
} from '#lib/domain/persistence/creationAccess.js';
import { error, type LoadEvent } from '@sveltejs/kit';
import { get } from 'svelte/store';
import { hasApproval } from '../conditions';
import { isScopedCustomRole, readCatalogue, roleSelection } from './customRoles';

export async function loadCustomRoles(event: LoadEvent, team?: string) {
	const selection = roleSelection(event.url);
	const access = await load_TeamAccessPermissions({
		event,
		variables: team ? { team } : {},
		blocking: true
	});
	const accessResult = get(access.TeamAccessPermissions);
	if (accessResult.errors?.length || !accessResult.data) {
		error(502, 'Unable to check access to custom roles. Try refreshing the page.');
	}
	if (!hasApproval(accessResult.data, 'iam.bindings.read')) {
		error(403, 'You do not have access to view custom roles at this scope.');
	}

	if (selection.mode === 'list') {
		const roles = await readCatalogue(async (after) => {
			const { TeamCustomRoleCatalogue } = await load_TeamCustomRoleCatalogue({
				event,
				variables: { ...(team ? { team } : {}), after },
				blocking: true
			});
			const result = get(TeamCustomRoleCatalogue);
			if (!result.errors?.length) return result.data?.accessRoles;
		}, 'Unable to load custom roles. Try refreshing the page.');
		return {
			mode: selection.mode,
			roles: roles.filter((role) => isScopedCustomRole(role, team)),
			...(await loadCreationAvailability(event, team, creationPermissions.role))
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
		return permissions.filter(
			(permission) =>
				permission.customRoleAllowed && (permission.teamScope || (!team && permission.tenantScope))
		);
	};

	if (selection.mode === 'create') {
		await requireCreationAvailability(event, team, creationPermissions.role);
		return { mode: selection.mode, permissions: await loadPermissions() };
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
	if (role?.__typename !== 'AccessRole' || !isScopedCustomRole(role, team)) {
		error(404, 'This custom role was not found at this scope.');
	}

	const { TeamCustomRoleAccess } = await load_TeamCustomRoleAccess({
		event,
		variables: team ? { team, name: role.name } : {},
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
		return { mode: selection.mode, role };
	}
	const canUpdate = approved('iam.roles.update');
	return {
		mode: selection.mode,
		role,
		canUpdate,
		canDelete,
		permissions: canUpdate ? await loadPermissions() : []
	};
}
