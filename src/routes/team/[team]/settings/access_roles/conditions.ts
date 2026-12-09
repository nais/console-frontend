import type { TeamAccessPermissions$result, TeamAccessRoles$result } from '$houdini';
import { AccessGrantScope, ViewerAccessDecision } from '$houdini/graphql/enums';

export type LabelMatch = { key: string; value: string };

export function isManualTeamRole(
	role: Pick<
		TeamAccessRoles$result['accessRoles']['edges'][number]['node'],
		'manualGrantAllowed' | 'grantScopes'
	>
) {
	return role.manualGrantAllowed && role.grantScopes.includes(AccessGrantScope.TEAM);
}

export function isManualRole(role: Parameters<typeof isManualTeamRole>[0], team?: string) {
	return team
		? isManualTeamRole(role)
		: role.manualGrantAllowed && role.grantScopes.includes(AccessGrantScope.TENANT);
}

export function guidedCondition(environments: readonly string[], labels: readonly LabelMatch[]) {
	const terms: string[] = [];
	const keys = new Set<string>();

	if (environments.length) {
		const matches = [...new Set(environments)].map(
			(environment) => `resource.environment == ${JSON.stringify(environment)}`
		);
		terms.push(matches.length === 1 ? matches[0] : `(${matches.join(' || ')})`);
	}

	for (const label of labels) {
		const key = label.key.trim();
		if (!key) {
			return { condition: null, error: 'Every label match needs a key.' };
		}
		if (keys.has(key)) {
			return { condition: null, error: 'Use each label key only once.' };
		}
		keys.add(key);
		const literal = JSON.stringify(key);
		terms.push(
			`(${literal} in resource.labels && resource.labels[${literal}] == ${JSON.stringify(label.value)})`
		);
	}

	return { condition: terms.length ? terms.join(' && ') : null, error: null };
}

export function grantManagementPermission(
	role: Pick<TeamAccessRoles$result['accessRoles']['edges'][number]['node'], 'permissions'>
) {
	return role.permissions.some(
		(permission) =>
			permission === 'iam.bindings.manage' || permission === 'iam.bindings.manage_admins'
	)
		? 'iam.bindings.manage_admins'
		: 'iam.bindings.manage';
}

export function hasApproval(
	data: TeamAccessPermissions$result | null | undefined,
	permission: string
) {
	return (
		data?.viewerAccess.some(
			(status) =>
				status.permission === permission &&
				status.allowed &&
				status.decision === ViewerAccessDecision.ALLOWED
		) ?? false
	);
}

export function canManageRole(
	data: TeamAccessPermissions$result | null | undefined,
	role: Parameters<typeof grantManagementPermission>[0],
	team: string | undefined,
	audience = false
) {
	const permission = grantManagementPermission(role);
	if (audience && permission === 'iam.bindings.manage_admins') return false;
	return (
		hasApproval(data, permission) || (!team && hasApproval(data, 'iam.bindings.manage_admins'))
	);
}
