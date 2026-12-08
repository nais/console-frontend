import {
	load_TeamAccessGrantSubjects,
	load_TeamAccessPermissions,
	load_TeamAccessRoles
} from '$houdini';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error } from '@sveltejs/kit';
import { get } from 'svelte/store';
import { hasApproval } from './conditions';
import { loadGrantDetails } from './grantDetails';
import {
	grantSubjectFilterInput,
	grantSubjectFilters,
	hasGrantFilters
} from './grantSubjectFilters';

export async function load(event) {
	const parent = await event.parent();
	const permissions = await load_TeamAccessPermissions({
		event,
		variables: { team: event.params.team },
		blocking: true
	});
	const access = get(permissions.TeamAccessPermissions);
	const caller = get(parent.UserInfo).data?.me;
	if (access.errors?.length || !access.data || !caller || !('id' in caller)) {
		error(503, 'Unable to check access to team role assignments. Try refreshing the page.');
	}
	if (caller.id !== access.data.me.id) {
		error(503, 'Your session has changed. Refresh the page to check access.');
	}
	if (!hasApproval(access.data, 'iam.bindings.read')) {
		error(403, 'You do not have access to view role assignments for this team.');
	}

	const { searchParams } = event.url;
	const filters = grantSubjectFilters(searchParams);
	const roleSearch = searchParams.get('roleSearch')?.trim() ?? '';
	const before = searchParams.get('before') || '';
	const after = searchParams.get('after') || '';
	const roleBefore = searchParams.get('roleBefore') || '';
	const roleAfter = searchParams.get('roleAfter') || '';
	const selectedRoleBefore = searchParams.get('selectedRoleBefore') || '';
	const selectedRoleAfter = searchParams.get('selectedRoleAfter') || '';
	const [roles, subjects] = await Promise.all([
		load_TeamAccessRoles({
			event,
			variables: { team: event.params.team },
			blocking: true
		}),
		load_TeamAccessGrantSubjects({
			event,
			variables: {
				team: event.params.team,
				...(hasGrantFilters(filters) ? { filter: grantSubjectFilterInput(filters) } : {}),
				...(before ? { before, last: 20 } : { after, first: 20 }),
				...(roleSearch ? { roleFilter: { search: roleSearch } } : {}),
				...(roleBefore ? { roleBefore, lastRoles: 20 } : { roleAfter, firstRoles: 20 }),
				...(selectedRoleBefore
					? { selectedRoleBefore, lastSelectedRoles: 20 }
					: { selectedRoleAfter, firstSelectedRoles: 20 })
			},
			blocking: true
		})
	]);
	const recipients =
		get(subjects.TeamAccessGrantSubjects).data?.team.accessGrantSubjects.nodes ?? [];
	const grantDetails = await loadGrantDetails(
		recipients.flatMap(({ recipientID, grants }) => [
			...(recipientID ? [recipientID] : []),
			...grants.nodes.map(({ roleID }) => roleID)
		]),
		get(roles.TeamAccessRoles).data?.accessRoles.nodes ?? [],
		event
	);

	return {
		...(await addPageMeta(event, {
			title: 'Access Roles',
			pageHeaderTitle: 'Team Settings',
			breadcrumbs: [{ label: 'Team Settings', href: '/team/[team]/settings' }]
		})),
		...permissions,
		...roles,
		...subjects,
		filters,
		roleSearch,
		grantDetails: grantDetails.details,
		grantDetailErrors: grantDetails.errors
	};
}
