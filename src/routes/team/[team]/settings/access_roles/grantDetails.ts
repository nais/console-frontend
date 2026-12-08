import {
	load_TeamAccessNode,
	type TeamAccessNode$result,
	type TeamAccessRoles$result
} from '$houdini';
import { get } from 'svelte/store';
import type { LoadEvent, RequestEvent } from '@sveltejs/kit';

export type GrantDetails = Record<string, TeamAccessNode$result['node']>;

export async function loadGrantDetails(
	ids: Iterable<string>,
	roles: TeamAccessRoles$result['accessRoles']['edges'],
	event?: LoadEvent | RequestEvent
) {
	const details: GrantDetails = {};
	const errors: { message: string }[] = [];
	for (const { node: role } of roles) {
		details[role.id] = {
			__typename: 'AccessRole',
			id: role.id,
			name: role.name,
			permissions: role.permissions,
			grantScopes: role.grantScopes,
			manualGrantAllowed: role.manualGrantAllowed
		};
	}
	const results = await Promise.all(
		[...new Set(ids)]
			.filter((id) => !details[id])
			.map(async (id) => {
				const query = await load_TeamAccessNode({
					variables: { id },
					...(event ? { event } : {}),
					blocking: true
				});
				return { id, result: get(query.TeamAccessNode) };
			})
	);
	for (const { id, result } of results) {
		details[id] = result.data?.node ?? null;
		if (result.errors?.length) {
			errors.push(...result.errors);
		} else if (!result.data) {
			errors.push({ message: 'Some grant details could not be loaded.' });
		}
	}
	return { details, errors };
}
