import {
	TeamAccessNodeStore,
	TeamAccessPermissionsStore,
	load_TeamAccessRoles,
	load_TenantAccessRoles,
	type TeamAccessPermissions$result,
	type TeamAccessRoles$result
} from '$houdini';
import { error, type LoadEvent, type RequestEvent } from '@sveltejs/kit';
import { get } from 'svelte/store';
import type { RoleAssignment } from './assignment';
import { canManageRole, hasApproval, isManualRole } from './conditions';
import { grantAudienceLabel, isGrantAudience, isTenantGrantAudience } from './grantAudience';
import { loadGrantDetails, type GrantDetails } from './grantDetails';
import { loadTeamRecipientGrants, type TeamGrantRecipient } from './recipientGrants';

export type RecipientRoleDraft = {
	entries: { grantID: string; assignment: RoleAssignment }[];
	removed: string[];
};

type TeamRole = Pick<
	TeamAccessRoles$result['accessRoles']['edges'][number]['node'],
	'grantScopes' | 'manualGrantAllowed' | 'permissions'
>;

export function canEditRole(
	access: TeamAccessPermissions$result,
	role: TeamRole,
	isAudience: boolean,
	team: string | undefined
) {
	return isManualRole(role, team) && canManageRole(access, role, team, isAudience);
}

export function editableRole(
	access: TeamAccessPermissions$result,
	role: GrantDetails[string] | undefined,
	isAudience: boolean,
	team: string | undefined
) {
	return role?.__typename === 'AccessRole' && canEditRole(access, role, isAudience, team)
		? role
		: null;
}

async function loadRecipientNode(
	event: LoadEvent | RequestEvent,
	team: string | undefined,
	recipientID: string
) {
	const result = await new TeamAccessNodeStore().fetch({
		event,
		variables: { id: recipientID },
		policy: 'NetworkOnly',
		blocking: true
	});
	const recipient = result.data?.node;
	if (result.errors?.length) error(503, 'Unable to load who the roles are assigned to.');
	if (
		(recipient?.__typename !== 'User' && recipient?.__typename !== 'ServiceAccount') ||
		recipient.id !== recipientID ||
		(recipient.__typename === 'ServiceAccount' && recipient.team && recipient.team.slug !== team)
	) {
		error(404, 'Assignment target not found at this scope.');
	}
	return recipient;
}

export async function loadRecipientRoleEditor(
	event: LoadEvent | RequestEvent,
	team: string | undefined,
	recipientKey: string,
	callerID?: string
) {
	const access = await new TeamAccessPermissionsStore().fetch({
		event,
		variables: team ? { team } : {},
		policy: 'NetworkOnly',
		blocking: true
	});
	if (!access.data || access.errors?.length || (callerID && access.data.me.id !== callerID)) {
		error(503, 'Unable to check access to role assignments. Try refreshing the page.');
	}
	const audience = isGrantAudience(recipientKey) ? recipientKey : null;
	if (audience && isTenantGrantAudience(audience) === !!team) {
		error(404, 'This group does not receive grants at this scope.');
	}
	const canManage = hasApproval(access.data, 'iam.bindings.manage');
	const canManageAdmins =
		(!audience || !team) && hasApproval(access.data, 'iam.bindings.manage_admins');
	if (!hasApproval(access.data, 'iam.bindings.read') || (!canManage && !canManageAdmins)) {
		error(403, 'You do not have access to edit roles at this scope.');
	}
	const [recipient, { store: TeamAccessRoles, result: roles }] = await Promise.all([
		audience
			? { __typename: 'Audience' as const, id: audience, name: grantAudienceLabel(audience) }
			: loadRecipientNode(event, team, recipientKey),
		team
			? load_TeamAccessRoles({ event, variables: { team }, blocking: true }).then(
					({ TeamAccessRoles }) => ({
						store: TeamAccessRoles,
						result: get(TeamAccessRoles)
					})
				)
			: load_TenantAccessRoles({ event, blocking: true }).then(({ TenantAccessRoles }) => ({
					store: TenantAccessRoles,
					result: get(TenantAccessRoles)
				}))
	]);
	if (!roles.data || roles.errors?.length)
		error(503, 'Unable to load assignable roles. Try again.');

	const target: TeamGrantRecipient = audience ? { audience } : { recipientID: recipientKey };
	const snapshot = await loadTeamRecipientGrants(target, team, event).catch(() => {
		error(503, 'Unable to load current assignments. Try again.');
	});
	const { details, errors } = await loadGrantDetails(
		snapshot.grants.map(({ roleID }) => roleID),
		roles.data.accessRoles.edges,
		event
	);
	return {
		recipient,
		target,
		snapshot,
		TeamAccessRoles,
		access: access.data,
		details,
		detailErrors: errors,
		environments:
			'team' in roles.data
				? roles.data.team.environments.map(({ environment }) => environment.name)
				: []
	};
}
