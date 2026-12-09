import {
	load_TeamAccessPermissions,
	load_TenantAccessGrantSubjects,
	load_TenantAccessRoles
} from '$houdini';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error } from '@sveltejs/kit';
import { get } from 'svelte/store';
import { hasApproval } from '../../team/[team]/settings/access_roles/conditions';
import { loadGrantDetails } from '../../team/[team]/settings/access_roles/grantDetails';
import {
	grantOverviewVariables,
	grantSubjectFilters
} from '../../team/[team]/settings/access_roles/grantSubjectFilters';
import type { PageLoad } from './$types';

export const load: PageLoad = async (event) => {
	const parent = await event.parent();
	const permissions = await load_TeamAccessPermissions({ event, blocking: true });
	const access = get(permissions.TeamAccessPermissions);
	const caller = get(parent.UserInfo).data?.me;
	if (
		access.errors?.length ||
		!access.data ||
		!caller ||
		!('id' in caller) ||
		caller.id !== access.data.me.id
	) {
		error(503, 'Unable to check access to tenant role assignments. Try refreshing the page.');
	}
	if (!hasApproval(access.data, 'iam.bindings.read')) {
		error(403, 'You do not have access to view tenant role assignments.');
	}

	const filters = grantSubjectFilters(event.url.searchParams);
	const { roleSearch, variables } = grantOverviewVariables(event.url.searchParams, filters);
	const [roles, subjects] = await Promise.all([
		load_TenantAccessRoles({ event, blocking: true }),
		load_TenantAccessGrantSubjects({ event, variables, blocking: true })
	]);
	const recipients = get(subjects.TenantAccessGrantSubjects).data?.accessGrantSubjects.edges ?? [];
	const grantDetails = await loadGrantDetails(
		recipients.flatMap(({ node: { grants } }) => grants.edges.map(({ node }) => node.roleID)),
		get(roles.TenantAccessRoles).data?.accessRoles.edges ?? [],
		event
	);
	return {
		...(await addPageMeta(event, {
			title: 'Access roles',
			pageHeaderTitle: 'Tenant access roles'
		})),
		...permissions,
		...subjects,
		filters,
		roleSearch,
		grantDetails: grantDetails.details,
		grantDetailErrors: grantDetails.errors
	};
};
