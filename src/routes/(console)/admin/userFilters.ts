import { UserSource } from '$houdini';

export const usersDependency = 'admin:users';

export type Source = (typeof UserSource)[keyof typeof UserSource];

const sourceLabels: Record<Source, string> = { NAIS: 'Nais', TENANT: 'Tenant' };
export const sourceOptions = Object.values(UserSource)
	.sort()
	.map((value) => ({ value, label: sourceLabels[value] }));

export function userSources(params: URLSearchParams) {
	const selected = params.get('source')?.split(',') ?? [];
	return sourceOptions.flatMap(({ value }) => (selected.includes(value) ? [value] : []));
}

export function userAdminFilter(params: URLSearchParams) {
	const value = params.get('isAdmin');
	return value === 'true' ? true : value === 'false' ? false : undefined;
}
