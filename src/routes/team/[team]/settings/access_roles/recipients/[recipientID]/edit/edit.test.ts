import { beforeEach, expect, test, vi } from 'vitest';
import { readable } from 'svelte/store';
import { actions } from './+page.server';

const mocks = vi.hoisted(() => ({
	fetchPermissions: vi.fn(),
	fetchNode: vi.fn(),
	loadRoles: vi.fn(),
	loadTenantRoles: vi.fn(),
	loadGrants: vi.fn(),
	mutate: vi.fn()
}));
vi.mock('$houdini', () => ({
	EditTeamAccessGrantStore: class {
		mutate = mocks.mutate;
	},
	TeamAccessPermissionsStore: class {
		fetch = mocks.fetchPermissions;
	},
	TeamAccessNodeStore: class {
		fetch = mocks.fetchNode;
	},
	load_TeamAccessRoles: mocks.loadRoles,
	load_TenantAccessRoles: mocks.loadTenantRoles
}));
vi.mock('../../../recipientGrants', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../recipientGrants')>()),
	loadTeamRecipientGrants: mocks.loadGrants
}));

const editRole = {
	__typename: 'AccessRole',
	id: 'editor',
	name: 'Editor',
	permissions: [],
	manualGrantAllowed: true,
	grantScopes: ['TEAM']
};
const adminRole = { ...editRole, id: 'admin', name: 'Admin', permissions: ['iam.bindings.manage'] };
const newRole = { ...editRole, id: 'viewer', name: 'Viewer' };
const expiresAt = new Date('2099-01-02T03:04:05Z');
const snapshot = {
	recipientID: 'user-id',
	teamSlug: 'team-a',
	revision: 'v1',
	grants: [
		{ id: 'edit', roleID: 'editor', condition: 'true', expiresAt, managed: false },
		{ id: 'remove', roleID: 'editor', condition: 'false', expiresAt: null, managed: false },
		{ id: 'protected', roleID: 'admin', condition: null, expiresAt: null, managed: false },
		{ id: 'managed', roleID: 'editor', condition: null, expiresAt: null, managed: true }
	]
};
const approval = (permission: string) => ({ permission, allowed: true, decision: 'ALLOWED' });
function allowManagement(...permissions: string[]) {
	mocks.fetchPermissions.mockResolvedValue({
		data: { viewerAccess: ['iam.bindings.read', ...permissions].map(approval) }
	});
}

function request(
	options: {
		recipientID?: string;
		revision?: string;
		editedGrant?: string;
		removedGrant?: string;
		newRoleID?: string;
	} = {}
) {
	const form = new URLSearchParams([
		['revision', options.revision ?? 'v1'],
		['removeGrantID', options.removedGrant ?? 'remove'],
		['grantID', options.editedGrant ?? 'edit'],
		['grantID', ''],
		['roleID', 'editor'],
		['roleID', options.newRoleID ?? 'viewer'],
		['assignment.0.conditionMode', 'advanced'],
		['assignment.0.advancedCondition', 'resource.environment == "dev"'],
		['assignment.0.expiryMode', 'at'],
		['assignment.0.localExpiry', '2099-01-02T03:04'],
		['assignment.0.timeZone', 'UTC'],
		['assignment.1.conditionMode', 'none'],
		['assignment.1.expiryMode', 'never']
	]);
	return {
		params: { team: 'team-a', recipientID: options.recipientID ?? 'user-id' },
		request: new Request('http://localhost', { method: 'POST', body: form })
	} as Parameters<typeof actions.default>[0];
}

beforeEach(() => {
	vi.resetAllMocks();
	allowManagement('iam.bindings.manage');
	mocks.fetchNode.mockResolvedValue({
		data: { node: { __typename: 'User', id: 'user-id', name: 'Ada', email: 'ada@example.com' } }
	});
	mocks.loadRoles.mockResolvedValue({
		TeamAccessRoles: readable({
			data: {
				team: { environments: [{ environment: { name: 'dev' } }] },
				accessRoles: {
					edges: [editRole, adminRole, newRole].map((node) => ({ cursor: node.id, node }))
				}
			}
		})
	});
	mocks.loadGrants.mockResolvedValue(snapshot);
	mocks.mutate.mockResolvedValue({
		data: {
			setAccessGrants: { recipient: { id: 'user-id' }, audience: null, grants: { revision: 'v2' } }
		}
	});
});

test('saves edits, additions and removals without a reason, retaining protected grants and exact expiries', async () => {
	const event = request();
	await expect(actions.default(event)).rejects.toMatchObject({
		status: 303,
		location: '/team/team-a/settings/access_roles'
	});
	expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
		{
			input: {
				teamSlug: 'team-a',
				recipientID: 'user-id',
				expectedRevision: 'v1',
				grants: [
					{
						grantID: 'edit',
						roleID: 'editor',
						condition: 'resource.environment == "dev"',
						expiresAt
					},
					{ grantID: 'protected', roleID: 'admin', condition: null, expiresAt: null },
					{ roleID: 'viewer', condition: null, expiresAt: null }
				]
			}
		},
		{ event }
	);
});

test.each(['TENANT_USERS', 'ALL_USERS'])(
	'edits %s without including team scope or replacing managed grants',
	async (audience) => {
		const event = request({ recipientID: audience });
		event.params = { recipientID: audience };
		mocks.loadTenantRoles.mockResolvedValue({
			TenantAccessRoles: readable({
				data: {
					accessRoles: {
						edges: [editRole, adminRole, newRole].map((role) => ({
							node: { ...role, grantScopes: ['TENANT'] }
						}))
					}
				}
			})
		});
		mocks.mutate.mockResolvedValue({
			data: {
				setAccessGrants: { recipient: null, audience, grants: { revision: 'v2' } }
			}
		});
		await expect(actions.default(event)).rejects.toMatchObject({
			status: 303,
			location: '/admin/access_roles'
		});
		expect(mocks.loadGrants).toHaveBeenCalledExactlyOnceWith({ audience }, undefined, event);
		expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
			{
				input: {
					audience,
					expectedRevision: 'v1',
					grants: [
						{
							grantID: 'edit',
							roleID: 'editor',
							condition: 'resource.environment == "dev"',
							expiresAt
						},
						{ grantID: 'protected', roleID: 'admin', condition: null, expiresAt: null },
						{ roleID: 'viewer', condition: null, expiresAt: null }
					]
				}
			},
			{ event }
		);
	}
);

test.each(['protected', 'managed', 'other-recipient'])(
	'refuses to remove an uneditable grant (%s) even if submitted in the form',
	async (removedGrant) => {
		await expect(actions.default(request({ removedGrant }))).resolves.toMatchObject({
			status: 403
		});
		expect(mocks.mutate).not.toHaveBeenCalled();
	}
);

test('rejects a stale revision without applying any change', async () => {
	await expect(actions.default(request({ revision: 'stale' }))).resolves.toMatchObject({
		status: 409,
		data: { stale: true }
	});
	expect(mocks.mutate).not.toHaveBeenCalled();
});

test('saves the group as one recipient without editing its managed grant', async () => {
	const event = request({ recipientID: 'TEAM_MEMBERS' });
	const untouched = { id: 'untouched', roleID: 'editor', condition: null, expiresAt: null };
	mocks.loadGrants.mockResolvedValue({
		revision: 'v1',
		grants: [
			...snapshot.grants.filter(({ id }) => id !== 'protected'),
			{ ...untouched, managed: false }
		]
	});
	mocks.mutate.mockResolvedValue({
		data: {
			setAccessGrants: { recipient: null, audience: 'TEAM_MEMBERS', grants: { revision: 'v2' } }
		}
	});

	await expect(actions.default(event)).rejects.toMatchObject({
		status: 303,
		location: '/team/team-a/settings/access_roles'
	});
	expect(mocks.fetchNode).not.toHaveBeenCalled();
	expect(mocks.loadGrants).toHaveBeenCalledExactlyOnceWith(
		{ audience: 'TEAM_MEMBERS' },
		'team-a',
		event
	);
	expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
		{
			input: {
				teamSlug: 'team-a',
				audience: 'TEAM_MEMBERS',
				expectedRevision: 'v1',
				grants: [
					{
						grantID: 'edit',
						roleID: 'editor',
						condition: 'resource.environment == "dev"',
						expiresAt
					},
					{ grantID: untouched.id, roleID: untouched.roleID, condition: null, expiresAt: null },
					{ roleID: 'viewer', condition: null, expiresAt: null }
				]
			}
		},
		{ event }
	);
});

test('does not confirm a save when the API returns another group', async () => {
	mocks.mutate.mockResolvedValue({
		data: {
			setAccessGrants: { recipient: null, audience: 'TEAM_OWNERS', grants: { revision: 'v2' } }
		}
	});
	await expect(actions.default(request({ recipientID: 'TEAM_MEMBERS' }))).resolves.toMatchObject({
		status: 502,
		data: { stale: true }
	});
});

test('checks the same group for changes after a mutation error', async () => {
	const event = request({ recipientID: 'TEAM_MEMBERS' });
	mocks.loadGrants.mockResolvedValueOnce(snapshot).mockResolvedValueOnce({ revision: 'v2' });
	mocks.mutate.mockResolvedValue({ errors: [{ message: 'Save failed' }] });
	await expect(actions.default(event)).resolves.toMatchObject({
		status: 409,
		data: { stale: true }
	});
	expect(mocks.loadGrants).toHaveBeenNthCalledWith(
		2,
		{ audience: 'TEAM_MEMBERS' },
		'team-a',
		event
	);
});

test('does not allow administrative roles for groups even with admin management approval', async () => {
	allowManagement('iam.bindings.manage', 'iam.bindings.manage_admins');
	await expect(
		actions.default(request({ recipientID: 'TEAM_MEMBERS', newRoleID: 'admin' }))
	).resolves.toMatchObject({ status: 403 });
	expect(mocks.mutate).not.toHaveBeenCalled();
});
