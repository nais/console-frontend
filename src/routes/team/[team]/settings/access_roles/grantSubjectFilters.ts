import type { AccessGrantSubjectType$options, TeamAccessGrantInheritance$options } from '$houdini';
import type { AccessGrantSubjectFilter } from '$houdini/graphql/inputs';
import { assignmentSourceLabels } from './grantAssignmentSource';

export const recipientTypeLabels = {
	USER: 'Users',
	SERVICE_ACCOUNT: 'Service accounts',
	GROUP: 'Team groups',
	REPOSITORY: 'Repositories'
} satisfies Record<AccessGrantSubjectType$options, string>;

export const grantSourceLabels = {
	manual: assignmentSourceLabels.DIRECT,
	managed: 'Managed assignments'
};

export const recipientCursorReset = { before: '', after: '' };
export const roleCursorReset = { roleBefore: '', roleAfter: '' };
export const selectedRoleCursorReset = { selectedRoleBefore: '', selectedRoleAfter: '' };

export type GrantInheritance = TeamAccessGrantInheritance$options;

export const inheritanceQueryValues = {
	TEAM_ONLY: '',
	INCLUDE_INHERITED: 'include',
	INHERITED_ONLY: 'only'
} satisfies Record<GrantInheritance, string>;

export function requestedGrantInheritance(params: URLSearchParams): GrantInheritance {
	const value = params.get('inheritance');
	if (value === inheritanceQueryValues.INCLUDE_INHERITED) return 'INCLUDE_INHERITED';
	if (value === inheritanceQueryValues.INHERITED_ONLY) return 'INHERITED_ONLY';
	return 'TEAM_ONLY';
}

export function grantSubjectFilters(params: URLSearchParams, now = Date.now()) {
	return {
		search: params.get('q')?.trim() ?? '',
		recipientTypes: selectedValues(params, 'recipientType').filter(isRecipientType),
		roleIDs: selectedValues(params, 'role'),
		sources: selectedValues(params, 'source').filter(isGrantSource),
		conditional: params.get('conditional') === 'true',
		expiresBefore: params.get('expiring') === 'true' ? new Date(now + 30 * 86_400_000) : null
	};
}

function selectedValues(params: URLSearchParams, key: string) {
	return [
		...new Set(
			(params.get(key) ?? '')
				.split(',')
				.map((value) => value.trim())
				.filter(Boolean)
		)
	];
}

function isRecipientType(value: string): value is AccessGrantSubjectType$options {
	return Object.hasOwn(recipientTypeLabels, value);
}

function isGrantSource(value: string): value is keyof typeof grantSourceLabels {
	return Object.hasOwn(grantSourceLabels, value);
}

export type GrantSubjectFilters = ReturnType<typeof grantSubjectFilters>;

export function grantOverviewVariables(params: URLSearchParams, filters: GrantSubjectFilters) {
	const before = params.get('before') || '';
	const after = params.get('after') || '';
	const roleSearch = params.get('roleSearch')?.trim() || '';
	const roleBefore = params.get('roleBefore') || '';
	const roleAfter = params.get('roleAfter') || '';
	const selectedRoleBefore = params.get('selectedRoleBefore') || '';
	const selectedRoleAfter = params.get('selectedRoleAfter') || '';
	return {
		roleSearch,
		variables: {
			...(hasGrantFilters(filters) ? { filter: grantSubjectFilterInput(filters) } : {}),
			...(before ? { before, last: 20 } : { after, first: 20 }),
			...(roleSearch ? { roleFilter: { search: roleSearch } } : {}),
			...(roleBefore ? { roleBefore, lastRoles: 20 } : { roleAfter, firstRoles: 20 }),
			...(selectedRoleBefore
				? { selectedRoleBefore, lastSelectedRoles: 20 }
				: { selectedRoleAfter, firstSelectedRoles: 20 })
		}
	};
}

export function hasGrantFilters(filters: GrantSubjectFilters) {
	return !!(
		filters.search ||
		filters.recipientTypes.length ||
		filters.sources.length ||
		hasGrantTermsFilter(filters)
	);
}

export function grantSubjectFilterInput({
	search,
	recipientTypes,
	roleIDs,
	sources,
	conditional,
	expiresBefore
}: GrantSubjectFilters): AccessGrantSubjectFilter {
	return {
		...(search ? { search } : {}),
		...(recipientTypes.length ? { recipientTypes } : {}),
		...(roleIDs.length ? { roleIDs } : {}),
		...(sources.length === 1 ? { managed: sources[0] === 'managed' } : {}),
		...(conditional ? { conditional } : {}),
		...(expiresBefore ? { expiresBefore } : {})
	};
}

export function hasGrantTermsFilter({
	roleIDs,
	sources,
	conditional,
	expiresBefore
}: GrantSubjectFilters) {
	return !!(roleIDs.length || sources.length === 1 || conditional || expiresBefore);
}

export function grantMatchesFilter(
	grant: { roleID: string; managed: boolean; condition: string | null; expiresAt: Date | null },
	filters: GrantSubjectFilters
) {
	return (
		(!filters.roleIDs.length || filters.roleIDs.includes(grant.roleID)) &&
		(filters.sources.length !== 1 ||
			filters.sources.includes(grant.managed ? 'managed' : 'manual')) &&
		(!filters.conditional || grant.condition !== null) &&
		(!filters.expiresBefore ||
			(grant.expiresAt !== null && grant.expiresAt <= filters.expiresBefore))
	);
}
