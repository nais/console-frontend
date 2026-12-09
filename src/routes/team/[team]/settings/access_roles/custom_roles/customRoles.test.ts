import type { LoadEvent } from '@sveltejs/kit';
import { readable } from 'svelte/store';
import { beforeEach, expect, test, vi } from 'vitest';
import { actions } from './+page.server';
import { readCatalogue } from './customRoles';
import { loadCustomRoles } from './loadCustomRoles';

const mocks = vi.hoisted(() => ({
	fetch: vi.fn(),
	mutate: vi.fn(),
	availability: vi.fn(),
	bindings: vi.fn(),
	catalogue: vi.fn()
}));
vi.mock('$houdini', async () => ({
	...(await import('$houdini/graphql/enums')),
	graphql: () => ({ mutate: mocks.mutate }),
	TeamCustomRoleStore: class {
		fetch = mocks.fetch;
	},
	load_ResourceCreationAccess: mocks.availability,
	load_TeamAccessPermissions: mocks.bindings,
	load_TeamCustomRolePermissionCatalogue: mocks.catalogue
}));

const role = {
	__typename: 'AccessRole',
	id: 'role-id',
	ownerTeamSlug: 'team-a',
	predefined: false,
	name: 'Builders',
	description: '',
	permissions: ['applications.read', 'applications.update']
};
const path = '/team/team-a/settings/access_roles/custom_roles';

function event(query: string, fields: Record<string, string | string[]> = {}) {
	const url = new URL(`${path}?${query}`, 'http://localhost');
	const form = new FormData();
	for (const [name, values] of Object.entries(fields)) {
		for (const value of typeof values === 'string' ? [values] : values) {
			form.append(name, value);
		}
	}
	return {
		params: { team: 'team-a' },
		url,
		request: new Request(url, { method: 'POST', body: form })
	} as Parameters<typeof actions.default>[0];
}

beforeEach(() => {
	vi.resetAllMocks();
	mocks.fetch.mockResolvedValue({ data: { node: role } });
});

test('creates a role scoped to the route team, not the submitted team', async () => {
	mocks.mutate.mockResolvedValue({ data: { createAccessRole: { role: { id: role.id } } } });
	const request = event('role=new', {
		name: ' Builders ',
		description: ' Build apps ',
		permissions: ['applications.update'],
		teamSlug: 'another-team'
	});
	await expect(actions.default(request)).rejects.toMatchObject({ status: 303, location: path });
	expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
		{
			input: {
				name: 'Builders',
				description: 'Build apps',
				permissions: ['applications.update'],
				teamSlug: 'team-a'
			}
		},
		{ event: request }
	);
});

test('tenant custom role creation omits teamSlug and cannot delete a team-owned role', async () => {
	mocks.mutate.mockResolvedValue({ data: { createAccessRole: { role: { id: role.id } } } });
	const create = event('role=new', {
		name: 'Tenant builders',
		permissions: 'applications.update',
		teamSlug: 'team-a'
	});
	create.params = {};
	await expect(actions.default(create)).rejects.toMatchObject({
		status: 303,
		location: '/admin/access_roles/custom_roles'
	});
	expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
		{
			input: { name: 'Tenant builders', description: '', permissions: ['applications.update'] }
		},
		{ event: create }
	);

	mocks.mutate.mockClear();
	const remove = event(`role=${role.id}&delete=1`);
	remove.params = {};
	await expect(actions.default(remove)).resolves.toMatchObject({ status: 404 });
	expect(mocks.mutate).not.toHaveBeenCalled();
});

test('changing only the description does not replace a newer permission list', async () => {
	mocks.fetch.mockResolvedValue({
		data: { node: { ...role, permissions: ['applications.read'] } }
	});
	mocks.mutate.mockResolvedValue({ data: { updateAccessRole: { role: { id: role.id } } } });
	const request = event(`role=${role.id}`, {
		name: role.name,
		description: 'Build apps',
		permissions: [...role.permissions].reverse(),
		'original-name': role.name,
		'original-description': '',
		'original-permissions': role.permissions
	});
	await expect(actions.default(request)).rejects.toMatchObject({ status: 303 });
	expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
		{ input: { roleID: role.id, description: 'Build apps' } },
		{ event: request }
	);
});

test('does not send a deletion for a role owned by another team', async () => {
	mocks.fetch.mockResolvedValue({ data: { node: { ...role, ownerTeamSlug: 'team-b' } } });
	await expect(actions.default(event(`role=${role.id}&delete=1`))).resolves.toMatchObject({
		status: 404
	});
	expect(mocks.mutate).not.toHaveBeenCalled();
});

test('keeps the role when the API reports active grants and can delete once they are revoked', async () => {
	mocks.mutate
		.mockResolvedValueOnce({
			errors: [{ message: 'Role in use', extensions: { code: 'ROLE_IN_USE' } }]
		})
		.mockResolvedValueOnce({ data: { deleteAccessRole: { deletedID: role.id } } });
	const request = () => event(`role=${role.id}&delete=1`);
	await expect(actions.default(request())).resolves.toMatchObject({
		status: 409,
		data: { message: expect.stringContaining('This role has active assignments.') }
	});
	await expect(actions.default(request())).rejects.toMatchObject({ status: 303, location: path });
});

test('loads later catalogue pages and rejects a stalled cursor rather than returning partial data', async () => {
	const first = { edges: [{ node: 'first' }], pageInfo: { hasNextPage: true, endCursor: 'a' } };
	const last = { edges: [{ node: 'last' }], pageInfo: { hasNextPage: false, endCursor: 'b' } };
	await expect(
		readCatalogue(async (after) => (after ? last : first), 'Unable to load')
	).resolves.toEqual(['first', 'last']);
	await expect(readCatalogue(async () => first, 'Unable to load')).rejects.toMatchObject({
		status: 502
	});
});

test.each([
	{ team: 'team-a', availability: 'UNAVAILABLE' },
	{ team: undefined, availability: 'NEEDS_INPUT' }
])(
	'uses $availability to gate the direct create page at scope $team',
	async ({ team, availability }) => {
		const loadEvent = { url: new URL(`${path}?role=new`, 'http://localhost') } as LoadEvent;
		mocks.bindings.mockResolvedValue({
			TeamAccessPermissions: readable({
				data: {
					viewerAccess: [{ permission: 'iam.bindings.read', allowed: true, decision: 'ALLOWED' }]
				}
			})
		});
		mocks.availability.mockResolvedValue({
			ResourceCreationAccess: readable({
				data: {
					viewerAccess: [
						{
							permission: 'iam.roles.create',
							allowed: false,
							decision: 'UNRESOLVED_ATTRIBUTES',
							availability
						}
					]
				}
			})
		});
		mocks.catalogue.mockResolvedValue({
			TeamCustomRolePermissionCatalogue: readable({
				data: {
					accessPermissions: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } }
				}
			})
		});
		const result = loadCustomRoles(loadEvent, team);
		if (availability === 'UNAVAILABLE') {
			await expect(result).rejects.toMatchObject({ status: 403 });
			expect(mocks.catalogue).not.toHaveBeenCalled();
		} else {
			await expect(result).resolves.toEqual({ mode: 'create', permissions: [] });
		}
		expect(mocks.availability).toHaveBeenCalledExactlyOnceWith({
			event: loadEvent,
			variables: {
				checks: [
					{
						permission: 'iam.roles.create',
						checkAvailability: true,
						requireDirectTeamGrant: false,
						...(team ? { teamSlug: team } : {})
					}
				]
			},
			blocking: true
		});
	}
);
