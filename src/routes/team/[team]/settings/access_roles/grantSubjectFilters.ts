import type { AccessGrantSubjectType$options } from '$houdini';
import type { AccessGrantSubjectFilter } from '$houdini/graphql/inputs';

export const recipientTypeLabels = {
	USER: 'Users',
	SERVICE_ACCOUNT: 'Service accounts',
	GROUP: 'Team groups',
	REPOSITORY: 'Repositories'
} satisfies Record<AccessGrantSubjectType$options, string>;

export const grantFilterParams = [
	'q',
	'recipientType',
	'role',
	'source',
	'conditional',
	'expiring'
];
export const recipientCursorReset = { before: '', after: '' };
export const roleCursorReset = { roleBefore: '', roleAfter: '' };

export function grantSubjectFilters(params: URLSearchParams, now = Date.now()) {
	const recipientType = params.get('recipientType');
	const source = params.get('source');
	return {
		search: params.get('q')?.trim() ?? '',
		recipientType: isRecipientType(recipientType) ? recipientType : null,
		roleID: params.get('role') ?? '',
		managed: source === 'manual' ? false : source === 'managed' ? true : null,
		conditional: params.get('conditional') === 'true',
		expiresBefore: params.get('expiring') === 'true' ? new Date(now + 30 * 86_400_000) : null
	};
}

function isRecipientType(value: string | null): value is AccessGrantSubjectType$options {
	return value !== null && Object.hasOwn(recipientTypeLabels, value);
}

export type GrantSubjectFilters = ReturnType<typeof grantSubjectFilters>;

export function hasGrantFilters(filters: GrantSubjectFilters) {
	return !!(filters.search || filters.recipientType || hasGrantTermsFilter(filters));
}

export function grantSubjectFilterInput({
	search,
	recipientType,
	roleID,
	managed,
	conditional,
	expiresBefore
}: GrantSubjectFilters): AccessGrantSubjectFilter {
	return {
		...(search ? { search } : {}),
		...(recipientType ? { recipientType } : {}),
		...(roleID ? { roleID } : {}),
		...(managed !== null ? { managed } : {}),
		...(conditional ? { conditional } : {}),
		...(expiresBefore ? { expiresBefore } : {})
	};
}

export function hasGrantTermsFilter({
	roleID,
	managed,
	conditional,
	expiresBefore
}: GrantSubjectFilters) {
	return !!(roleID || managed !== null || conditional || expiresBefore);
}

export function grantMatchesFilter(
	grant: { roleID: string; managed: boolean; condition: string | null; expiresAt: Date | null },
	filters: GrantSubjectFilters
) {
	return (
		(!filters.roleID || filters.roleID === grant.roleID) &&
		(filters.managed === null || filters.managed === grant.managed) &&
		(!filters.conditional || grant.condition !== null) &&
		(!filters.expiresBefore ||
			(grant.expiresAt !== null && grant.expiresAt <= filters.expiresBefore))
	);
}
