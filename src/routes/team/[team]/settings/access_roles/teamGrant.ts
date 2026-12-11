import { base as consoleBase } from '$app/paths';
import { TeamAccessNodeStore, TeamAccessPermissionsStore, TeamGrantStore } from '$houdini';
import { AccessGrantScope } from '$houdini/graphql/enums';
import { error, type LoadEvent, type RequestEvent } from '@sveltejs/kit';
import { grantManagementPermission, hasApproval, isManualTeamRole } from './conditions';

export const accessRolesPath = (team?: string) =>
	consoleBase +
	(team ? `/team/${encodeURIComponent(team)}/settings/access_roles` : '/admin/access_roles');

export const customRolesPath = (team?: string) => `${accessRolesPath(team)}/custom_roles`;

export const grantPath = (team: string, grantID: string) =>
	`${accessRolesPath(team)}/${encodeURIComponent(grantID)}`;

export const recipientRolesPath = (team: string | undefined, recipientID: string) =>
	`${accessRolesPath(team)}/recipients/${encodeURIComponent(recipientID)}/edit`;

export async function loadTeamGrant(event: LoadEvent | RequestEvent, team: string, id: string) {
	const access = await new TeamAccessPermissionsStore().fetch({
		event,
		variables: { team },
		policy: 'NetworkOnly',
		blocking: true
	});
	if (!access.data || access.errors?.length)
		error(503, 'Unable to check access to team role assignments.');
	if (!hasApproval(access.data, 'iam.bindings.read'))
		error(403, 'You do not have access to view role assignments for this team.');

	const result = await new TeamGrantStore().fetch({
		event,
		variables: { team, id },
		blocking: true
	});
	const grant = result.data?.node;
	if (
		grant?.__typename !== 'AccessGrant' ||
		grant.scope !== AccessGrantScope.TEAM ||
		grant.teamSlug !== team ||
		grant.id !== id
	) {
		if (!result.data) error(503, 'Unable to load the assignment. Try again.');
		error(404, 'Assignment not found on this team.');
	}
	if (result.errors?.length) error(503, 'Unable to load the assignment. Try again.');

	const lookup = (id: string) =>
		new TeamAccessNodeStore().fetch({
			event,
			variables: { id },
			policy: 'NetworkOnly',
			blocking: true
		});
	const [roleResult, recipientResult] = await Promise.all([
		lookup(grant.roleID),
		grant.recipientID ? lookup(grant.recipientID) : null
	]);
	const roleNode = roleResult.errors?.length ? null : roleResult.data?.node;
	const role = roleNode?.__typename === 'AccessRole' ? roleNode : null;
	const recipientNode = recipientResult?.errors?.length ? null : recipientResult?.data?.node;
	const recipient =
		recipientNode?.__typename === 'User' || recipientNode?.__typename === 'ServiceAccount'
			? recipientNode
			: null;
	const status = grant.revokedAt
		? 'Removed'
		: grant.expiresAt && grant.expiresAt.getTime() <= Date.now()
			? 'Expired'
			: 'Active';
	const canEdit = Boolean(
		status === 'Active' &&
		!grant.managed &&
		recipient &&
		role &&
		isManualTeamRole(role) &&
		hasApproval(access.data, grantManagementPermission(role))
	);
	return {
		grant,
		role,
		recipient,
		status,
		canEdit,
		environments: result.data?.team.environments.map(({ environment }) => environment.name) ?? []
	};
}
