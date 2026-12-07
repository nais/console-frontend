import {
	TeamAccessNodeStore,
	TeamAccessPermissionsStore,
	load_TeamAccessRoles,
	type TeamAccessPermissions$result,
	type TeamAccessRoles$result
} from '$houdini';
import { error, type LoadEvent, type RequestEvent } from '@sveltejs/kit';
import { get } from 'svelte/store';
import type { RoleAssignment } from './assignment';
import { grantManagementPermission, hasApproval, isManualTeamRole } from './conditions';
import { grantAudienceLabel, isGrantAudience } from './grantAudience';
import { loadGrantDetails, type GrantDetails } from './grantDetails';
import { loadTeamRecipientGrants, type TeamGrantRecipient } from './recipientGrants';

export type RecipientRoleDraft = {
	entries: { grantID: string; assignment: RoleAssignment }[];
	removed: string[];
	revokeReason: string;
};

type TeamRole = Pick<
	TeamAccessRoles$result['accessRoles']['nodes'][number],
	'grantScopes' | 'manualGrantAllowed' | 'permissions'
>;

export function canEditRole(
	access: TeamAccessPermissions$result,
	role: TeamRole,
	isAudience: boolean
) {
	const permission = grantManagementPermission(role);
	return (
		isManualTeamRole(role) &&
		(!isAudience || permission === 'iam.bindings.manage') &&
		hasApproval(access, permission)
	);
}

export function editableRole(
	access: TeamAccessPermissions$result,
	role: GrantDetails[string] | undefined,
	isAudience: boolean
) {
	return role?.__typename === 'AccessRole' && canEditRole(access, role, isAudience) ? role : null;
}

async function loadRecipientNode(
	event: LoadEvent | RequestEvent,
	team: string,
	recipientID: string
) {
	const result = await new TeamAccessNodeStore().fetch({
		event,
		variables: { id: recipientID },
		policy: 'NetworkOnly',
		blocking: true
	});
	const recipient = result.data?.node;
	if (result.errors?.length) error(503, 'Unable to load the grant recipient.');
	if (
		(recipient?.__typename !== 'User' && recipient?.__typename !== 'ServiceAccount') ||
		recipient.id !== recipientID ||
		(recipient.__typename === 'ServiceAccount' && recipient.team && recipient.team.slug !== team)
	) {
		error(404, 'Recipient not found for this team.');
	}
	return recipient;
}

export async function loadRecipientRoleEditor(
	event: LoadEvent | RequestEvent,
	team: string,
	recipientKey: string,
	callerID?: string
) {
	const access = await new TeamAccessPermissionsStore().fetch({
		event,
		variables: { team },
		policy: 'NetworkOnly',
		blocking: true
	});
	if (!access.data || access.errors?.length || (callerID && access.data.me.id !== callerID)) {
		error(503, 'Unable to check access to team role assignments. Try refreshing the page.');
	}
	const audience = isGrantAudience(recipientKey) ? recipientKey : null;
	const canManage = hasApproval(access.data, 'iam.bindings.manage');
	const canManageAdmins = !audience && hasApproval(access.data, 'iam.bindings.manage_admins');
	if (!hasApproval(access.data, 'iam.bindings.read') || (!canManage && !canManageAdmins)) {
		error(403, 'You do not have access to edit roles for this team.');
	}
	const [recipient, { TeamAccessRoles }] = await Promise.all([
		audience
			? { __typename: 'Audience' as const, id: audience, name: grantAudienceLabel(audience) }
			: loadRecipientNode(event, team, recipientKey),
		load_TeamAccessRoles({ event, variables: { team }, blocking: true })
	]);
	const roles = get(TeamAccessRoles);
	if (!roles.data || roles.errors?.length) error(503, 'Unable to load team roles. Try again.');

	const target: TeamGrantRecipient = audience ? { audience } : { recipientID: recipientKey };
	const snapshot = await loadTeamRecipientGrants(target, team, event).catch(() => {
		error(503, 'Unable to load current grants for this recipient. Try again.');
	});
	const { details, errors } = await loadGrantDetails(
		snapshot.grants.map(({ roleID }) => roleID),
		roles.data.accessRoles.nodes,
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
		environments: roles.data.team.environments.map(({ environment }) => environment.name)
	};
}
