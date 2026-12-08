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
