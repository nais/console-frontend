import { get, readable } from 'svelte/store';
import { beforeEach, expect, test, vi } from 'vitest';
import { marshalInputs } from 'houdini/runtime/scalars';
import {
	TeamAccessGrantSubjectsStore,
	TeamAccessNodeStore,
	TeamAccessPermissionsStore,
	TeamAccessRolesStore,
	TeamAccessUsersStore,
	TeamAccessTeamServiceAccountsStore,
	UserInfoStore,
	load_TeamAccessGrantSubjects,
	load_TeamAccessNode,
	load_TeamAccessPermissions,
	load_TeamAccessRoles,
	load_TeamAccessUsers,
	load_TeamAccessTeamServiceAccounts,
	type TeamAccessPermissions$result
} from '$houdini';
import artifact from '$houdini/artifacts/TeamAccessGrantSubjects';
import houdiniConfig from '../../../../../../houdini.config.js';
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
	load_TeamAccessGrantSubjects: vi.fn(),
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
	vi.mocked(load_TeamAccessGrantSubjects).mockResolvedValue({
		TeamAccessGrantSubjects: new TeamAccessGrantSubjectsStore()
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
	expect(load_TeamAccessGrantSubjects).not.toHaveBeenCalled();
});

test('denied access prevents loading protected role and grant lists', async () => {
	vi.mocked(load_TeamAccessPermissions).mockResolvedValue({
		TeamAccessPermissions: permissions(false)
	});
	await expect(load(event())).rejects.toMatchObject({ status: 403 });
	expect(load_TeamAccessRoles).not.toHaveBeenCalled();
	expect(load_TeamAccessGrantSubjects).not.toHaveBeenCalled();
});

test('loads only this team with bounded recipient pagination', async () => {
	const input = event('?before=cursor');
	await load(input);
	expect(load_TeamAccessGrantSubjects).toHaveBeenCalledExactlyOnceWith({
		event: input,
		variables: {
			team: 'example',
			before: 'cursor',
			last: 20,
			roleAfter: '',
			firstRoles: 20,
			selectedRoleAfter: '',
			firstSelectedRoles: 20
		},
		blocking: true
	});
	expect(load_TeamAccessRoles).toHaveBeenCalledExactlyOnceWith({
		event: input,
		variables: { team: 'example' },
		blocking: true
	});
});

test.each([
	['include', 'INCLUDE_INHERITED'],
	['only', 'INHERITED_ONLY']
])('passes %s inheritance to GraphQL when tenant read is allowed', async (param, inheritance) => {
	const input = event(`?inheritance=${param}&after=scope-cursor`);
	const result = await load(input);
	expect(result).toMatchObject({ canReadInherited: true, inheritance });
	expect(load_TeamAccessGrantSubjects).toHaveBeenCalledExactlyOnceWith({
		event: input,
		variables: expect.objectContaining({ team: 'example', inheritance, after: 'scope-cursor' }),
		blocking: true
	});
});

test('strips inherited scope and its cursors when the caller can only read team assignments', async () => {
	vi.mocked(load_TeamAccessPermissions).mockImplementation(async (options) => ({
		TeamAccessPermissions: permissions(!!options?.variables?.team)
	}));
	await expect(
		load(event('?inheritance=only&before=old&roleAfter=old&selectedRoleAfter=old&q=Ada'))
	).rejects.toMatchObject({
		status: 302,
		location: '/team/example/settings/access_roles?q=Ada'
	});
	expect(load_TeamAccessGrantSubjects).not.toHaveBeenCalled();

	const result = await load(event('?q=Ada'));
	expect(result).toMatchObject({ canReadInherited: false, inheritance: 'TEAM_ONLY' });
	expect(vi.mocked(load_TeamAccessGrantSubjects).mock.calls[0][0]?.variables).not.toHaveProperty(
		'inheritance'
	);
});

test('applies recipient and grant filters to the server query independently of role option search', async () => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2027-01-01T10:00:00Z'));
	try {
		const input = event(
			'?q=+Ada+&recipientType=USER,SERVICE_ACCOUNT,USER&role=role-id,second-role-id&source=manual&conditional=true&expiring=true&roleSearch=editor&roleAfter=options-cursor'
		);
		const result = await load(input);
		expect(load_TeamAccessGrantSubjects).toHaveBeenCalledExactlyOnceWith({
			event: input,
			variables: {
				team: 'example',
				after: '',
				first: 20,
				filter: {
					search: 'Ada',
					recipientTypes: ['USER', 'SERVICE_ACCOUNT'],
					roleIDs: ['role-id', 'second-role-id'],
					managed: false,
					conditional: true,
					expiresBefore: new Date('2027-01-31T10:00:00Z')
				},
				roleFilter: { search: 'editor' },
				roleAfter: 'options-cursor',
				firstRoles: 20,
				selectedRoleAfter: '',
				firstSelectedRoles: 20
			},
			blocking: true
		});
		expect(result.filters.expiresBefore).toEqual(new Date('2027-01-31T10:00:00Z'));
		expect(
			marshalInputs({
				artifact,
				input: vi.mocked(load_TeamAccessGrantSubjects).mock.calls[0][0]?.variables,
				config: { scalars: houdiniConfig.scalars }
			})
		).toMatchObject({ filter: { expiresBefore: '2027-01-31T10:00:00.000Z' } });
	} finally {
		vi.useRealTimers();
	}
});

test.each([
	['manual', { recipientTypes: ['USER'], managed: false }],
	['manual,managed', { recipientTypes: ['USER'] }]
])('marshals grant filters without an expiry cutoff for source=%s', async (sources, filter) => {
	await load(event(`?recipientType=USER&source=${sources}`));
	const variables = vi.mocked(load_TeamAccessGrantSubjects).mock.calls[0][0]?.variables;
	const marshaled = marshalInputs({
		artifact,
		input: variables,
		config: { scalars: houdiniConfig.scalars }
	});
	expect(marshaled).toStrictEqual({ ...variables, filter });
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
	expect(load_TeamAccessGrantSubjects).not.toHaveBeenCalled();
});

test('does not request recipient nodes separately from the grant subject list', async () => {
	const query = new TeamAccessGrantSubjectsStore();
	vi.mocked(load_TeamAccessGrantSubjects).mockResolvedValue({
		TeamAccessGrantSubjects: Object.assign(
			query,
			readable({
				...get(query),
				data: {
					team: {
						accessGrantSubjects: {
							edges: [
								{
									cursor: 'user-subject',
									node: {
										recipient: {
											__typename: 'User',
											id: 'user-id',
											name: 'User',
											email: 'user@example.com'
										},
										grants: { edges: [] }
									}
								}
							]
						}
					}
				}
			})
		)
	});

	await load(event());

	expect(load_TeamAccessNode).not.toHaveBeenCalled();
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
	const result = await loadGrantDetails(['user-id', 'role-id', 'role-id'], []);
	expect(load_TeamAccessNode).toHaveBeenCalledTimes(2);
	expect(result.details['user-id']).toMatchObject({ email: 'user@example.com' });
	expect(result.details['role-id']).toMatchObject({ name: 'Role', manualGrantAllowed: false });
	expect(result.errors).toEqual([]);
});
