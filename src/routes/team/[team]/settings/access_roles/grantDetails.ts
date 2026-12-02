import {
	load_TeamAccessNode,
	type TeamAccessGrants$result,
	type TeamAccessNode$result,
	type TeamAccessRoles$result
} from '$houdini';
import { get } from 'svelte/store';
import type { LoadEvent } from '@sveltejs/kit';

export type GrantDetails = Record<string, TeamAccessNode$result['node']>;

export async function loadGrantDetails(
	grants: TeamAccessGrants$result['accessGrants']['nodes'],
	roles: TeamAccessRoles$result['accessRoles']['nodes'],
	event?: LoadEvent
) {
	const details: GrantDetails = {};
	const errors: { message: string }[] = [];
	for (const role of roles) {
		details[role.id] = {
			__typename: 'AccessRole',
			id: role.id,
			name: role.name,
			permissions: role.permissions,
			grantScopes: role.grantScopes,
			manualGrantAllowed: role.manualGrantAllowed
		};
	}
	const ids = new Set(
		grants.flatMap((grant) => [grant.roleID, ...(grant.recipientID ? [grant.recipientID] : [])])
	);
	const results = await Promise.all(
		[...ids]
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
