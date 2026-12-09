import type { TeamCustomRoleCatalogue$result } from '$houdini';
import type { UpdateAccessRoleInput } from '$houdini/graphql/inputs';
import { error } from '@sveltejs/kit';

export type Role = TeamCustomRoleCatalogue$result['accessRoles']['edges'][number]['node'];
export type RoleDraft = { name: string; description: string; permissions: readonly string[] };

export function isScopedCustomRole(
	role: Pick<Role, 'predefined' | 'ownerTeamSlug'>,
	team?: string
) {
	return !role.predefined && role.ownerTeamSlug === (team ?? null);
}

type Connection<Node> = {
	edges: readonly { node: Node }[];
	pageInfo: { hasNextPage: boolean; endCursor: string | null };
};

export async function readCatalogue<Node>(
	loadPage: (after: string | undefined) => Promise<Connection<Node> | undefined>,
	message: string
) {
	const items: Node[] = [];
	const seen = new Set<string>();
	let after: string | undefined;
	while (true) {
		const page = await loadPage(after);
		if (!page) error(502, message);
		items.push(...page.edges.map(({ node }) => node));
		if (!page.pageInfo.hasNextPage) return items;
		const cursor = page.pageInfo.endCursor;
		if (!cursor || seen.has(cursor)) error(502, message);
		seen.add(cursor);
		after = cursor;
	}
}

export function roleSelection(url: URL) {
	const id = url.searchParams.get('role');
	if (id === 'new') return { mode: 'create' } as const;
	if (id) {
		return { mode: url.searchParams.has('delete') ? 'delete' : 'edit', id } as const;
	}
	return { mode: 'list' } as const;
}

export function readRoleDraft(form: FormData, prefix = ''): RoleDraft {
	const text = (key: string) => {
		const value = form.get(`${prefix}${key}`);
		return typeof value === 'string' ? value.trim() : '';
	};
	return {
		name: text('name'),
		description: text('description'),
		permissions: [
			...new Set(
				form
					.getAll(`${prefix}permissions`)
					.filter((value): value is string => typeof value === 'string' && !!value.trim())
					.map((value) => value.trim())
			)
		]
	};
}

export function changedRoleFields(
	draft: RoleDraft,
	original: RoleDraft
): Omit<UpdateAccessRoleInput, 'roleID'> {
	const before = new Set(original.permissions);
	const changedPermissions =
		before.size !== draft.permissions.length ||
		draft.permissions.some((permission) => !before.has(permission));
	return {
		...(draft.name !== original.name ? { name: draft.name } : {}),
		...(draft.description !== original.description ? { description: draft.description } : {}),
		...(changedPermissions ? { permissions: [...draft.permissions] } : {})
	};
}
