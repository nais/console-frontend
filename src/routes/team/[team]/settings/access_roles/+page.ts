import {
	load_TeamAccessGrantSubjects,
	load_TeamAccessPermissions,
	load_TeamAccessRoles
} from '$houdini';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error, redirect } from '@sveltejs/kit';
import { get } from 'svelte/store';
import { hasApproval } from './conditions';
import { loadGrantDetails } from './grantDetails';
import {
	grantOverviewVariables,
	grantSubjectFilters,
	recipientCursorReset,
	requestedGrantInheritance,
	roleCursorReset,
	selectedRoleCursorReset
} from './grantSubjectFilters';

export async function load(event) {
	const parent = await event.parent();
	const [permissions, tenantAccess] = await Promise.all([
		load_TeamAccessPermissions({
			event,
			variables: { team: event.params.team },
			blocking: true
		}),
		load_TeamAccessPermissions({ event, blocking: true })
			.then(({ TeamAccessPermissions }) => get(TeamAccessPermissions))
			.catch(() => null)
	]);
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
	const inheritance = requestedGrantInheritance(searchParams);
	const canReadInherited =
		tenantAccess?.data?.me.id === caller.id &&
		!tenantAccess.errors?.length &&
		hasApproval(tenantAccess.data, 'iam.bindings.read');
	if (!canReadInherited && inheritance !== 'TEAM_ONLY') {
		const params = new URLSearchParams(searchParams);
		for (const key of Object.keys({
			inheritance: '',
			...recipientCursorReset,
			...roleCursorReset,
			...selectedRoleCursorReset
		})) {
			params.delete(key);
		}
		redirect(302, `${event.url.pathname}${params.size ? `?${params}` : ''}`);
	}
	const filters = grantSubjectFilters(searchParams);
	const { roleSearch, variables } = grantOverviewVariables(searchParams, filters);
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
				...variables,
				...(inheritance === 'TEAM_ONLY' ? {} : { inheritance })
			},
			blocking: true
		})
	]);
	const recipients =
		get(subjects.TeamAccessGrantSubjects).data?.team.accessGrantSubjects.edges ?? [];
	const grantDetails = await loadGrantDetails(
		recipients.flatMap(({ node: { grants } }) => grants.edges.map(({ node }) => node.roleID)),
		get(roles.TeamAccessRoles).data?.accessRoles.edges ?? [],
		event
	);

	return {
		...(await addPageMeta(event, {
			title: 'Access',
			pageHeaderTitle: 'Team Settings',
			breadcrumbs: [{ label: 'Team Settings', href: '/team/[team]/settings' }]
		})),
		...permissions,
		...roles,
		...subjects,
		filters,
		inheritance,
		canReadInherited,
		roleSearch,
		grantDetails: grantDetails.details,
		grantDetailErrors: grantDetails.errors
	};
}
