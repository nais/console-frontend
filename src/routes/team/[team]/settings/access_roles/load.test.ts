import { get, readable } from 'svelte/store';
import { beforeEach, expect, test, vi } from 'vitest';
import {
	TeamAccessGrantsStore,
	TeamAccessNodeStore,
	TeamAccessPermissionsStore,
	TeamAccessRolesStore,
	TeamAccessUsersStore,
	TeamAccessTeamServiceAccountsStore,
	UserInfoStore,
	load_TeamAccessGrants,
	load_TeamAccessNode,
	load_TeamAccessPermissions,
	load_TeamAccessRoles,
	load_TeamAccessUsers,
	load_TeamAccessTeamServiceAccounts,
	type TeamAccessPermissions$result
} from '$houdini';
import { load } from './+page';
import { load as loadAssignment } from './assign/+page';
import { loadGrantDetails } from './grantDetails';
import { AccessGrantScope } from '$houdini/graphql/enums';

vi.mock('$app/environment', () => ({ browser: false, building: false }));
vi.mock('$app/env', () => ({ browser: false, dev: false }));
vi.mock('$houdini', async (importOriginal) => ({
	...(await importOriginal<typeof import('$houdini')>()),
	load_TeamAccessPermissions: vi.fn(),
	load_TeamAccessRoles: vi.fn(),
	load_TeamAccessGrants: vi.fn(),
	load_TeamAccessNode: vi.fn(),
	load_TeamAccessUsers: vi.fn(),
	load_TeamAccessTeamServiceAccounts: vi.fn()
}));
vi.mock('#lib/utils/pageMeta.js', () => ({ addPageMeta: async () => ({ meta: {} }) }));

function permissions(allowed: boolean, manage = false) {
	const query = new TeamAccessPermissionsStore();
	const data: TeamAccessPermissions$result = {
		me: { __typename: 'User', id: 'caller-id' },
		viewerAccess: [
			{
				permission: 'iam.bindings.read',
				allowed,
				decision: allowed ? 'ALLOWED' : 'DENIED',
				preview: true
			},
			{
				permission: 'iam.bindings.manage',
				allowed: manage,
				decision: manage ? 'ALLOWED' : 'DENIED',
				preview: true
			}
		]
	};
	return Object.assign(query, readable({ ...get(query), data }));
}

function event(search = '') {
	const userInfo = new UserInfoStore();
	const UserInfo = Object.assign(
		userInfo,
		readable({
			...get(userInfo),
			data: { me: { __typename: 'User', id: 'caller-id' } }
		})
	);
	const partial: Partial<Parameters<typeof load>[0]> = {
		params: { team: 'example' },
		parent: vi.fn().mockResolvedValue({ UserInfo }),
		url: new URL(`http://localhost/team/example/settings/access_roles${search}`)
	};
	return partial as Parameters<typeof load>[0];
}

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(load_TeamAccessPermissions).mockResolvedValue({
		TeamAccessPermissions: permissions(true)
	});
	vi.mocked(load_TeamAccessRoles).mockResolvedValue({
		TeamAccessRoles: new TeamAccessRolesStore()
	});
	vi.mocked(load_TeamAccessGrants).mockResolvedValue({
		TeamAccessGrants: new TeamAccessGrantsStore()
	});
	vi.mocked(load_TeamAccessUsers).mockResolvedValue({
		TeamAccessUsers: new TeamAccessUsersStore()
	});
	vi.mocked(load_TeamAccessTeamServiceAccounts).mockResolvedValue({
		TeamAccessTeamServiceAccounts: new TeamAccessTeamServiceAccountsStore()
	});
});

function assignmentEvent() {
	const input = event();
	const partial: Partial<Parameters<typeof loadAssignment>[0]> = {
		parent: input.parent,
		url: input.url,
		params: { team: 'example' }
	};
	return partial as Parameters<typeof loadAssignment>[0];
}

test('assignment page requires management approval before loading recipient lists', async () => {
	await expect(loadAssignment(assignmentEvent())).rejects.toMatchObject({ status: 403 });
	expect(load_TeamAccessUsers).not.toHaveBeenCalled();
	expect(load_TeamAccessTeamServiceAccounts).not.toHaveBeenCalled();
});

test('assignment page loads initial paginated users and this team service accounts', async () => {
	vi.mocked(load_TeamAccessPermissions).mockResolvedValue({
		TeamAccessPermissions: permissions(true, true)
	});
	const input = assignmentEvent();
	await loadAssignment(input);
	expect(load_TeamAccessUsers).toHaveBeenCalledExactlyOnceWith({ event: input, blocking: true });
	expect(load_TeamAccessTeamServiceAccounts).toHaveBeenCalledExactlyOnceWith({
		event: input,
		variables: { team: 'example' },
		blocking: true
	});
	expect(load_TeamAccessGrants).not.toHaveBeenCalled();
});

test('denied access prevents loading protected role and grant lists', async () => {
	vi.mocked(load_TeamAccessPermissions).mockResolvedValue({
		TeamAccessPermissions: permissions(false)
	});
	await expect(load(event())).rejects.toMatchObject({ status: 403 });
	expect(load_TeamAccessRoles).not.toHaveBeenCalled();
	expect(load_TeamAccessGrants).not.toHaveBeenCalled();
});

test('loads only this team with bounded grant pagination', async () => {
	const input = event('?before=cursor');
	await load(input);
	expect(load_TeamAccessGrants).toHaveBeenCalledExactlyOnceWith({
		event: input,
		variables: { team: 'example', before: 'cursor', last: 20 },
		blocking: true
	});
	expect(load_TeamAccessRoles).toHaveBeenCalledExactlyOnceWith({
		event: input,
		variables: { team: 'example' },
		blocking: true
	});
});

test('permission query errors never grant access to the page', async () => {
	const query = permissions(true);
	vi.mocked(load_TeamAccessPermissions).mockResolvedValue({
		TeamAccessPermissions: Object.assign(
			query,
			readable({
				...get(query),
				errors: [{ message: 'Unavailable' }]
			})
		)
	});
	await expect(load(event())).rejects.toMatchObject({ status: 503 });
	expect(load_TeamAccessGrants).not.toHaveBeenCalled();
});

test('loads displayed user and missing role details once per unique ID', async () => {
	vi.mocked(load_TeamAccessNode).mockImplementation(async ({ variables }) => {
		const query = new TeamAccessNodeStore();
		return {
			TeamAccessNode: Object.assign(
				query,
				readable({
					...get(query),
					data: {
						node:
							variables?.id === 'user-id'
								? { __typename: 'User', id: 'user-id', name: 'User', email: 'user@example.com' }
								: {
										__typename: 'AccessRole',
										id: 'role-id',
										name: 'Role',
										permissions: [],
										manualGrantAllowed: false,
										grantScopes: [AccessGrantScope.TEAM]
									}
					}
				})
			)
		};
	});
	const grant = {
		id: 'grant-id',
		roleID: 'role-id',
		recipientID: 'user-id',
		repositoryName: null,
		condition: null,
		expiresAt: null,
		createdAt: new Date(),
		managed: false
	};
	const result = await loadGrantDetails([grant, { ...grant, id: 'other-grant' }], []);
	expect(load_TeamAccessNode).toHaveBeenCalledTimes(2);
	expect(result.details['user-id']).toMatchObject({ email: 'user@example.com' });
	expect(result.details['role-id']).toMatchObject({ name: 'Role', manualGrantAllowed: false });
	expect(result.errors).toEqual([]);
});
