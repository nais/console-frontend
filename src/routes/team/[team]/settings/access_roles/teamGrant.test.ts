import { beforeEach, expect, test, vi } from 'vitest';
import type { LoadEvent } from '@sveltejs/kit';
import { loadTeamGrant } from './teamGrant';

const mocks = vi.hoisted(() => ({ permissions: vi.fn(), grant: vi.fn(), node: vi.fn() }));
vi.mock('$houdini', () => ({
	TeamAccessPermissionsStore: class {
		fetch = mocks.permissions;
	},
	TeamGrantStore: class {
		fetch = mocks.grant;
	},
	TeamAccessNodeStore: class {
		fetch = mocks.node;
	}
}));
const event = {} as LoadEvent;
const grant = {
	__typename: 'AccessGrant',
	id: 'grant-id',
	scope: 'TEAM',
	teamSlug: 'team-a',
	roleID: 'role-id',
	recipientID: 'user-id',
	condition: 'resource.environment == "dev"',
	expiresAt: new Date('2099-01-02T03:04:05Z'),
	revokedAt: null,
	managed: false
};
const role = {
	__typename: 'AccessRole',
	id: 'role-id',
	name: 'Editor',
	permissions: [],
	manualGrantAllowed: true,
	grantScopes: ['TEAM']
};
function approve(...permissions: string[]) {
	mocks.permissions.mockResolvedValue({
		data: {
			viewerAccess: permissions.map((permission) => ({
				permission,
				allowed: true,
				decision: 'ALLOWED'
			}))
		}
	});
}
function showGrant(overrides: object = {}) {
	mocks.grant.mockResolvedValue({
		data: { node: { ...grant, ...overrides }, team: { environments: [] } }
	});
}
beforeEach(() => {
	vi.resetAllMocks();
	approve('iam.bindings.read', 'iam.bindings.manage');
	showGrant();
	mocks.node.mockImplementation(async ({ variables }) => ({
		data: {
			node:
				variables.id === 'role-id'
					? role
					: { __typename: 'User', id: 'user-id', name: 'Test user', email: 'user@example.com' }
		}
	}));
});

test('loads the full terms and enables editing for a grant manager', async () => {
	await expect(loadTeamGrant(event, 'team-a', 'grant-id')).resolves.toMatchObject({
		grant,
		role,
		recipient: { email: 'user@example.com' },
		canEdit: true,
		status: 'Active'
	});
	for (const fetch of [mocks.permissions, mocks.grant, mocks.node]) {
		expect(fetch).toHaveBeenCalledWith(expect.objectContaining({ blocking: true }));
	}
});

test('does not fetch a grant if read permission is denied', async () => {
	approve('iam.bindings.manage');
	await expect(loadTeamGrant(event, 'team-a', 'grant-id')).rejects.toMatchObject({ status: 403 });
	expect(mocks.grant).not.toHaveBeenCalled();
});

test.each([{ teamSlug: 'other-team' }, { scope: 'TENANT', teamSlug: null }])(
	'rejects a grant outside the route team (%j)',
	async (overrides) => {
		showGrant(overrides);
		await expect(loadTeamGrant(event, 'team-a', 'grant-id')).rejects.toMatchObject({ status: 404 });
		expect(mocks.node).not.toHaveBeenCalled();
	}
);

test.each([
	[{ managed: true }, 'Active'],
	[{ recipientID: null, repositoryName: 'org/repo' }, 'Active'],
	[{ expiresAt: new Date(0) }, 'Expired'],
	[{ revokedAt: new Date(0) }, 'Revoked']
])('allows inspection without editing for %j', async (overrides, status) => {
	showGrant(overrides);
	await expect(loadTeamGrant(event, 'team-a', 'grant-id')).resolves.toMatchObject({
		canEdit: false,
		status
	});
});

test('does not allow a read-only viewer or an ordinary manager to edit when higher authority is required', async () => {
	approve('iam.bindings.read');
	await expect(loadTeamGrant(event, 'team-a', 'grant-id')).resolves.toMatchObject({
		canEdit: false
	});
	const adminRole = { ...role, permissions: ['iam.bindings.manage'] };
	mocks.node.mockResolvedValueOnce({ data: { node: adminRole } });
	approve('iam.bindings.read', 'iam.bindings.manage');
	await expect(loadTeamGrant(event, 'team-a', 'grant-id')).resolves.toMatchObject({
		canEdit: false
	});
});
