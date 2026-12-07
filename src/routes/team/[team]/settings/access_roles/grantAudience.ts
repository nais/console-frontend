import type { AccessGrantAudience$options } from '$houdini';

const labels: Record<AccessGrantAudience$options, string> = {
	ALL_USERS: 'All signed-in users',
	TEAM_OWNERS: 'Team owners',
	TEAM_MEMBERS: 'Team members'
};

export function isGrantAudience(value: string): value is AccessGrantAudience$options {
	return Object.hasOwn(labels, value);
}

export function grantAudienceLabel(audience: AccessGrantAudience$options): string;
export function grantAudienceLabel(
	audience: AccessGrantAudience$options | null
): string | undefined;
export function grantAudienceLabel(audience: AccessGrantAudience$options | null) {
	return audience === null ? undefined : labels[audience];
}
