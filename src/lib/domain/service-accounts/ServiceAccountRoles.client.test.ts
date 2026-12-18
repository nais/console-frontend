import { AdminServiceAccountDetailStore, cache } from '$houdini';
import { flushSync, mount, unmount } from 'svelte';
import { onTestFinished, vi } from 'vitest';
import ServiceAccountDetail from './ServiceAccountDetail.svelte';

vi.mock('$app/env', () => ({ browser: true, dev: false }));
vi.mock('$app/environment', () => ({ browser: true, building: false }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('#lib/ui/PageModal.svelte', () => ({ pageModalClick: vi.fn() }));
vi.mock('#lib/domain/activity/ResourceActivityCard.svelte', () => ({ default: vi.fn() }));
vi.mock('./ServiceAccountAuthentications.svelte', () => ({ default: vi.fn() }));
vi.mock('$houdini', async (importOriginal) => {
	const houdini = await importOriginal<typeof import('$houdini')>();
	return {
		...houdini,
		graphql: (document: string) => {
			if (document.includes('fragment ServiceAccountRolesFragment')) {
				return new houdini.ServiceAccountRolesFragmentStore();
			}
			if (document.includes('mutation AssignRoleToServiceAccount')) {
				return new houdini.AssignRoleToServiceAccountStore();
			}
			if (document.includes('mutation RevokeRoleFromServiceAccount')) {
				return new houdini.RevokeRoleFromServiceAccountStore();
			}
			if (document.includes('mutation DeleteServiceAccount')) {
				return new houdini.DeleteServiceAccountStore();
			}
			if (document.includes('mutation UpdateServiceAccount')) {
				return new houdini.UpdateServiceAccountStore();
			}
			throw new Error('Unexpected service account document');
		}
	};
});

const accountID = 'service-account';
const availableRoles = ['Auditor', 'Operator'].map((name) => ({
	name,
	description: `${name} role`
}));
const unconfirmed =
	'Unable to confirm the role change. The change may have been saved. Refresh the page before trying again.';
const network = vi.fn<typeof fetch>();

function roles(names: string[]) {
	return {
		__typename: 'RoleConnection',
		edges: names.map((name) => ({
			__typename: 'RoleEdge',
			node: { __typename: 'Role', id: name, name, description: `${name} role` }
		}))
	};
}

function account(id: string, names: string[]) {
	return { __typename: 'ServiceAccount', id, roles: roles(names) };
}

function mutationResponse(
	operation: 'assignRoleToServiceAccount' | 'revokeRoleFromServiceAccount',
	serviceAccount: ReturnType<typeof account> | null
) {
	return Response.json({ data: { [operation]: { serviceAccount } } });
}

function detailResponse(id: string, names: string[]) {
	return Response.json({
		data: {
			serviceAccount: {
				...account(id, names),
				name: id,
				description: '',
				createdAt: '2026-01-01T00:00:00Z',
				updatedAt: '2026-01-01T00:00:00Z',
				lastUsedAt: null,
				team: null,
				workloadBindings: { edges: [], pageInfo: { totalCount: 0 } },
				tokens: { edges: [], pageInfo: { totalCount: 0 } },
				activityLog: {
					edges: [],
					pageInfo: {
						hasNextPage: false,
						hasPreviousPage: false,
						startCursor: null,
						endCursor: null
					}
				}
			},
			roles: roles(availableRoles.map(({ name }) => name))
		}
	});
}

async function mountRoles(names: string[]) {
	const query = new AdminServiceAccountDetailStore();
	const unsubscribe = query.subscribe(() => {});
	const { data } = await query
		.fetch({
			variables: { id: accountID },
			policy: 'NetworkOnly',
			fetch: async () => detailResponse(accountID, names)
		})
		.finally(unsubscribe);
	if (!data?.serviceAccount) throw new Error('Expected the service account fixture');
	const component = mount(ServiceAccountDetail, {
		target: document.body,
		props: {
			serviceAccount: data.serviceAccount,
			availableRoles,
			canManage: true,
			basePath: '/admin/service_accounts'
		}
	});
	onTestFinished(() => unmount(component));
	flushSync();
	await openEditor();
}

function button(name: string) {
	const match = [...document.querySelectorAll('button')].find(
		(button) => button.textContent?.trim() === name
	);
	if (!match) throw new Error(`Missing button: ${name}`);
	return match;
}

async function openEditor() {
	button('Actions').click();
	const edit = await vi.waitFor(() => {
		const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
			(item) => item.textContent?.trim() === 'Edit roles'
		);
		if (!item) throw new Error('Missing Edit roles item');
		return item;
	});
	edit.click();
	flushSync();
}

function checkbox(name = 'Auditor') {
	const input = document.querySelector<HTMLInputElement>(`input[type="checkbox"][value="${name}"]`);
	if (!input) throw new Error(`Missing checkbox for ${name}`);
	return input;
}

function expectRoles(names: string[]) {
	expect(
		[...document.querySelectorAll('input[type="checkbox"]:checked')].map((input) =>
			input.getAttribute('value')
		)
	).toEqual(names);
	expect(
		[...document.querySelectorAll('.role-list dt')].map((item) => item.textContent?.trim())
	).toEqual(names);
}

beforeEach(() => {
	vi.stubGlobal('fetch', network);
});

afterEach(() => {
	cache.reset();
	network.mockReset();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

const revoke = 'revokeRoleFromServiceAccount';
const apiError = 'Invalid role input.';
const missingAccount = { [revoke]: { serviceAccount: null } };

test.each([
	{ case: 'missing account', data: missingAccount },
	{
		case: 'different account',
		data: { [revoke]: { serviceAccount: account('other-account', []) } }
	},
	{ case: 'root resolver error', data: null, errors: [{ message: apiError, path: [revoke] }] },
	{ case: 'pathless gateway error', errors: [{ message: apiError }], status: 504 },
	{
		case: 'nested resolver error',
		data: missingAccount,
		errors: [{ message: apiError, path: [revoke, 'serviceAccount', 'roles'] }]
	},
	{
		case: 'confirmed pre-execution validation error',
		errors: [{ message: apiError, extensions: { code: 'GRAPHQL_VALIDATION_FAILED' } }],
		status: 422,
		expected: apiError
	}
])(
	'leaves the role unchanged and reports the outcome for $case',
	async ({ data, errors, status, expected = unconfirmed }) => {
		network.mockResolvedValueOnce(Response.json({ data, errors }, { status }));
		await mountRoles(['Auditor']);
		checkbox().click();
		await expect.poll(() => document.body.textContent).toContain(expected);
		expect(document.body.textContent).not.toContain(
			expected === unconfirmed ? apiError : unconfirmed
		);
		expectRoles(['Auditor']);
		expect(checkbox().matches(':disabled')).toBe(false);
		expect(network).toHaveBeenCalledOnce();
	}
);

test('reports uncertainty when the mutation request fails', async () => {
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});
	network.mockRejectedValueOnce(new Error('Network unavailable'));
	await mountRoles([]);
	checkbox().click();
	await expect.poll(() => document.body.textContent).toContain(unconfirmed);
	expectRoles([]);
	expect(log).toHaveBeenCalledOnce();
});

test('serializes role submissions and reflects successful assignment and revocation', async () => {
	const pending = Promise.withResolvers<Response>();
	network
		.mockReturnValueOnce(pending.promise)
		.mockResolvedValueOnce(mutationResponse(revoke, account(accountID, [])));
	await mountRoles([]);

	checkbox().click();
	await vi.waitFor(() => expect(network).toHaveBeenCalledOnce());
	button('Done').click();
	flushSync();
	expect(checkbox().closest('[hidden]')).not.toBeNull();
	await openEditor();
	expect(checkbox().closest('[hidden]')).toBeNull();
	expectRoles([]);
	expect(checkbox().matches(':disabled')).toBe(true);
	expect(checkbox('Operator').matches(':disabled')).toBe(true);
	checkbox().click();
	checkbox('Operator').click();
	expect(network).toHaveBeenCalledOnce();

	pending.resolve(mutationResponse('assignRoleToServiceAccount', account(accountID, ['Auditor'])));
	await vi.waitFor(() => {
		expect(checkbox().matches(':disabled')).toBe(false);
		expectRoles(['Auditor']);
	});
	expect(network).toHaveBeenCalledOnce();

	checkbox().click();
	await vi.waitFor(() => {
		expect(checkbox().matches(':disabled')).toBe(false);
		expectRoles([]);
	});
	expect(
		network.mock.calls.map(([, request]) => JSON.parse(String(request?.body)).operationName)
	).toEqual(['AssignRoleToServiceAccount', 'RevokeRoleFromServiceAccount']);
});
