import type { AccessGrantAudience$options } from '$houdini';

const labels: Record<AccessGrantAudience$options, string> = {
	ALL_USERS: 'All signed-in users',
	TENANT_USERS: 'All tenant users',
	TEAM_OWNERS: 'Team owners',
	TEAM_MEMBERS: 'Regular team members'
};

const descriptions: Partial<Record<AccessGrantAudience$options, string>> = {
	TENANT_USERS: 'Excludes users synced from the nais.io organization',
	TEAM_OWNERS: 'All owners of this team',
	TEAM_MEMBERS: 'Members of this team, excluding owners and viewers'
};

export const tenantGrantRecipients = [
	{ type: 'tenant-users', audience: 'TENANT_USERS' },
	{ type: 'all-users', audience: 'ALL_USERS' }
] as const;

type TenantGrantAudience = (typeof tenantGrantRecipients)[number]['audience'];

export function tenantAudienceForRecipientType(type: string): TenantGrantAudience | undefined {
	return tenantGrantRecipients.find((recipient) => recipient.type === type)?.audience;
}

export function isTenantGrantAudience(value: string): value is TenantGrantAudience {
	return tenantGrantRecipients.some(({ audience }) => audience === value);
}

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

export function grantAudienceDescription(audience: AccessGrantAudience$options | null) {
	return audience === null ? undefined : descriptions[audience];
}
