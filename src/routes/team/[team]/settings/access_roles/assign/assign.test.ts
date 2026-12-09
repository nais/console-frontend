import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { marshalInputs } from 'houdini/runtime/scalars';
import artifact from '$houdini/artifacts/SetTeamAccessGrants';
import { actions } from './+page.server';
import { AccessGrantScope } from '$houdini/graphql/enums';
import houdiniConfig from '../../../../../../../houdini.config.js';
import type { RoleAssignment } from '../assignment';

const mocks = vi.hoisted(() => ({
	permissions: vi.fn(),
	node: vi.fn(),
	roles: vi.fn(),
	grants: vi.fn(),
	audienceGrants: vi.fn(),
	mutate: vi.fn()
}));
vi.mock('$houdini', () => ({
	graphql: () => ({ mutate: mocks.mutate }),
	TeamAccessPermissionsStore: class {
		fetch = mocks.permissions;
	},
	TeamAccessNodeStore: class {
		fetch = mocks.node;
	},
	TeamAccessRolesStore: class {
		fetch = mocks.roles;
	},
	RecipientAccessGrantsStore: class {
		fetch = mocks.grants;
	},
	AudienceAccessGrantsStore: class {
		fetch = mocks.audienceGrants;
	}
}));
const fields = {
	recipientType: 'user',
	recipientID: 'user-id',
	recipient: 'user@example.com',
	serviceAccountTeam: 'example',
	expectedRevision: 'revision-1'
};
const expires = {
	expiryMode: 'at',
	localExpiry: '2027-01-15T16:30',
	timeZone: 'Europe/Oslo'
} as const;
const role = {
	__typename: 'AccessRole',
	id: 'role-id',
	permissions: ['valkeys.create'],
	manualGrantAllowed: true,
	grantScopes: [AccessGrantScope.TEAM]
};
const existingGrant = {
	id: 'existing-grant',
	roleID: 'existing-role',
	condition: 'resource.environment == "dev"',
	expiresAt: new Date('2027-01-01T10:00:00Z'),
	managed: false
};
function recipientGrants(recipientID = 'user-id', revision = 'revision-1') {
	return {
		data: {
			node: {
				__typename: recipientID === 'account-id' ? 'ServiceAccount' : 'User',
				id: recipientID,
				accessGrants: {
					revision,
					edges: [
						{ node: existingGrant },
						{ node: { ...existingGrant, id: 'managed-grant', managed: true } }
					],
					pageInfo: { hasNextPage: false, endCursor: null }
				}
			}
		},
		errors: null
	};
}
function event(
	overrides: Partial<Record<string, string>> = {},
	environments = ['dev', 'prod'],
	roleIDs = ['role-id'],
	terms: Partial<RoleAssignment>[] = []
) {
	const body = new FormData();
	for (const [key, value] of Object.entries({ ...fields, ...overrides })) {
		if (value !== undefined) body.set(key, value);
	}
	for (const [index, roleID] of roleIDs.entries()) {
		const assignment: RoleAssignment = {
			roleID,
			conditionMode: 'guided',
			environments,
			labels: [{ key: 'app', value: 'cache' }],
			advancedCondition: '',
			expiryMode: 'never',
			localExpiry: '',
			timeZone: '',
			...terms[index]
		};
		const prefix = `assignment.${index}.`;
		body.append('roleID', roleID);
		body.set(`${prefix}conditionMode`, assignment.conditionMode);
		body.set(`${prefix}expiryMode`, assignment.expiryMode);
		if (assignment.conditionMode === 'guided') {
			for (const environment of assignment.environments)
				body.append(`${prefix}environments`, environment);
			for (const label of assignment.labels) {
				body.append(`${prefix}labelKey`, label.key);
				body.append(`${prefix}labelValue`, label.value);
			}
		} else if (assignment.conditionMode === 'advanced') {
			body.set(`${prefix}advancedCondition`, assignment.advancedCondition);
		}
		if (assignment.expiryMode === 'at') {
			body.set(`${prefix}localExpiry`, assignment.localExpiry);
			body.set(`${prefix}timeZone`, assignment.timeZone);
		}
	}
	const partial: Partial<Parameters<typeof actions.default>[0]> = {
		params: { team: 'example' },
		request: new Request('http://localhost/team/example/settings/access_roles/assign', {
			method: 'POST',
			body
		})
	};
	return partial as Parameters<typeof actions.default>[0];
}
function access(allowed: boolean, preview = false, admin = false) {
	return {
		data: {
			me: { id: 'caller' },
			viewerAccess: [
				{ permission: 'iam.bindings.read', allowed: true, decision: 'ALLOWED', preview },
				{
					permission: 'iam.bindings.manage',
					allowed,
					decision: allowed ? 'ALLOWED' : 'DENIED',
					preview
				},
				{
					permission: 'iam.bindings.manage_admins',
					allowed: admin,
					decision: admin ? 'ALLOWED' : 'DENIED',
					preview
				}
			]
		},
		errors: null
	};
}
beforeEach(() => {
	vi.clearAllMocks();
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
	mocks.permissions.mockResolvedValue(access(true));
	mocks.node.mockImplementation(async ({ variables }) => ({
		data: {
			node: ['role-id', 'second-role', 'admin-role'].includes(variables.id)
				? {
						...role,
						id: variables.id,
						permissions: variables.id === 'admin-role' ? ['iam.bindings.manage'] : role.permissions
					}
				: variables.id === 'account-id'
					? {
							__typename: 'ServiceAccount',
							id: 'account-id',
							name: 'Bot',
							team: { slug: 'other-team' }
						}
					: { __typename: 'User', id: 'user-id', email: 'user@example.com' }
		},
		errors: null
	}));
	mocks.roles.mockResolvedValue({
		data: {
			team: { environments: [{ environment: { name: 'dev' } }, { environment: { name: 'prod' } }] }
		},
		errors: null
	});
	mocks.grants.mockImplementation(async ({ variables }) => recipientGrants(variables.recipientID));
	mocks.mutate.mockImplementation(async ({ input }) => ({
		data: {
			setAccessGrants: {
				recipient: { __typename: 'User', id: input.recipientID },
				grants: { revision: 'revision-2' }
			}
		},
		errors: null
	}));
});

test.each([
	{ recipientType: 'tenant-users', audience: 'TENANT_USERS', label: 'All tenant users' },
	{ recipientType: 'all-users', audience: 'ALL_USERS', label: 'All signed-in users' }
])(
	'assigns a grant to $label without replacing existing terms',
	async ({ recipientType, audience, label }) => {
		const request = event(
			{ recipientType, recipientID: audience, recipient: label },
			[],
			['role-id'],
			[{ conditionMode: 'none' }]
		);
		request.params = {};
		mocks.node.mockResolvedValue({
			data: { node: { ...role, grantScopes: [AccessGrantScope.TENANT] } }
		});
		mocks.audienceGrants.mockResolvedValue({
			data: { accessGrants: recipientGrants().data.node.accessGrants }
		});
		mocks.mutate.mockResolvedValue({
			data: {
				setAccessGrants: {
					audience,
					recipient: null,
					grants: { revision: 'revision-2' }
				}
			}
		});

		await expect(actions.default(request)).rejects.toMatchObject({
			status: 303,
			location: '/admin/access_roles'
		});
		expect(mocks.audienceGrants).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				variables: { audience }
			})
		);
		expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
			{
				input: {
					audience,
					expectedRevision: 'revision-1',
					grants: [
						{
							grantID: existingGrant.id,
							roleID: existingGrant.roleID,
							condition: existingGrant.condition,
							expiresAt: existingGrant.expiresAt
						},
						{ roleID: role.id, condition: null, expiresAt: null }
					]
				}
			},
			{ event: request }
		);
	}
);
afterEach(() => vi.useRealTimers());

test.each([
	{ recipientType: 'user', recipientID: 'user-id', recipient: 'user@example.com' },
	{ recipientType: 'service-account', recipientID: 'account-id', recipient: 'Bot (other-team)' }
])(
	'assigns multiple roles to $recipientType with independent terms in one save, then redirects',
	async (recipient) => {
		const input = event(
			recipient,
			['dev', 'prod'],
			['role-id', 'second-role'],
			[expires, { conditionMode: 'none' }]
		);
		await expect(actions.default(input)).rejects.toMatchObject({
			status: 303,
			location: '/team/example/settings/access_roles'
		});
		expect(mocks.permissions).toHaveBeenCalledExactlyOnceWith({
			event: input,
			variables: { team: 'example' },
			policy: 'NetworkOnly'
		});
		expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
			{
				input: {
					teamSlug: 'example',
					recipientID: recipient.recipientID,
					expectedRevision: 'revision-1',
					grants: [
						{
							grantID: existingGrant.id,
							roleID: existingGrant.roleID,
							condition: existingGrant.condition,
							expiresAt: existingGrant.expiresAt
						},
						{
							roleID: 'role-id',
							condition:
								'(resource.environment == "dev" || resource.environment == "prod") && ("app" in resource.labels && resource.labels["app"] == "cache")',
							expiresAt: new Date('2027-01-15T15:30:00Z')
						},
						{
							roleID: 'second-role',
							condition: null,
							expiresAt: null
						}
					]
				}
			},
			{ event: input }
		);
		expect(
			marshalInputs({
				artifact,
				input: mocks.mutate.mock.calls[0][0],
				config: { scalars: houdiniConfig.scalars }
			})
		).toMatchObject({
			input: {
				grants: [
					{ expiresAt: '2027-01-01T10:00:00.000Z' },
					{ expiresAt: '2027-01-15T15:30:00.000Z' },
					{ expiresAt: null }
				]
			}
		});
	}
);

test.each([true, false])(
	'a fresh server denial prevents mutation in preview=%s',
	async (preview) => {
		mocks.permissions.mockResolvedValue(access(false, preview));
		expect(await actions.default(event())).toMatchObject({
			status: 403,
			data: { recipientID: 'user-id', assignments: [{ environments: ['dev', 'prod'] }] }
		});
		expect(mocks.mutate).not.toHaveBeenCalled();
	}
);

test('permission query failure does not approve the request', async () => {
	mocks.permissions.mockResolvedValue({ data: null, errors: [{ message: 'Unavailable' }] });
	expect(await actions.default(event())).toMatchObject({ status: 503 });
	expect(mocks.mutate).not.toHaveBeenCalled();
});

test('one unapproved administrative role blocks the entire selection', async () => {
	expect(
		await actions.default(event({}, ['dev', 'prod'], ['role-id', 'admin-role']))
	).toMatchObject({ status: 403 });
	expect(mocks.mutate).not.toHaveBeenCalled();
});

test('saves ordinary and administrative roles together when both checks approve', async () => {
	mocks.permissions.mockResolvedValue(access(true, false, true));
	await expect(
		actions.default(event({}, ['dev', 'prod'], ['role-id', 'admin-role']))
	).rejects.toMatchObject({ status: 303 });
	expect(mocks.mutate).toHaveBeenCalledOnce();
	expect(
		mocks.mutate.mock.calls[0][0].input.grants.map((grant: { roleID: string }) => grant.roleID)
	).toEqual(['existing-role', 'role-id', 'admin-role']);
});

test.each([
	{ manualGrantAllowed: false, grantScopes: [AccessGrantScope.TEAM] },
	{ manualGrantAllowed: true, grantScopes: [AccessGrantScope.TENANT] }
])('rejects forged or stale selections of ineligible roles: %j', async (metadata) => {
	mocks.node.mockResolvedValueOnce({ data: { node: role }, errors: null }).mockResolvedValueOnce({
		data: { node: { ...role, id: 'second-role', ...metadata } },
		errors: null
	});
	expect(
		await actions.default(event({}, ['dev', 'prod'], ['role-id', 'second-role']))
	).toMatchObject({
		status: 400,
		data: {
			assignments: [{ roleID: 'role-id' }, { roleID: 'second-role' }],
			error: 'A selected role cannot be assigned manually to a team.'
		}
	});
	expect(mocks.mutate).not.toHaveBeenCalled();
});

test('mutation denials preserve all fields and do not redirect', async () => {
	mocks.mutate.mockResolvedValue({ errors: [{ message: 'Denied after preflight' }] });
	const advanced = {
		conditionMode: 'advanced',
		advancedCondition: 'resource.name == "cache"'
	} as const;
	expect(
		await actions.default(
			event({}, ['dev', 'prod'], ['role-id', 'second-role'], [expires, advanced])
		)
	).toMatchObject({
		status: 400,
		data: {
			error: 'Denied after preflight',
			recipient: 'user@example.com',
			assignments: [
				{
					roleID: 'role-id',
					environments: ['dev', 'prod'],
					labels: [{ key: 'app', value: 'cache' }],
					...expires
				},
				{ roleID: 'second-role', ...advanced, expiryMode: 'never' }
			]
		}
	});
});

test.each([
	{
		overrides: { recipientType: 'service-account' },
		environments: ['dev'],
		error: 'account type'
	},
	{
		overrides: { recipient: 'other@example.com' },
		environments: ['dev'],
		error: 'selection has changed'
	},
	{ overrides: {}, environments: ['outside-team'], error: 'environments belonging to this team' },
	{ overrides: { recipientID: '' }, environments: ['dev'], error: 'Choose who to assign' }
])(
	'rejects invalid recipient or environment inputs: $error',
	async ({ overrides, environments, error }) => {
		const result = await actions.default(event(overrides, environments));
		expect(result).toMatchObject({ status: 400, data: { error: expect.stringContaining(error) } });
		expect(mocks.mutate).not.toHaveBeenCalled();
	}
);

test('passes advanced conditions to the API without evaluating them', async () => {
	const input = event(
		{},
		[],
		['role-id'],
		[{ conditionMode: 'advanced', advancedCondition: 'resource.name == "cache"' }]
	);
	await expect(actions.default(input)).rejects.toMatchObject({ status: 303 });
	expect(mocks.mutate.mock.calls[0][0].input.grants.at(-1).condition).toBe(
		'resource.name == "cache"'
	);
});

test('requires a revision before reading or saving any recipient grants', async () => {
	expect(await actions.default(event({ expectedRevision: '' }))).toMatchObject({ status: 400 });
	expect(mocks.grants).not.toHaveBeenCalled();
	expect(mocks.mutate).not.toHaveBeenCalled();
});

test('reloads a stale submitted snapshot and clears the old selection without saving', async () => {
	const result = await actions.default(
		event({ expectedRevision: 'outdated' }, ['dev', 'prod'], ['role-id', 'second-role'])
	);
	expect(result).toMatchObject({
		status: 409,
		data: {
			assignments: [],
			expectedRevision: 'revision-1',
			grantSnapshot: { recipientID: 'user-id', teamSlug: 'example', revision: 'revision-1' }
		}
	});
	expect(mocks.mutate).not.toHaveBeenCalled();
});

test.each([false, true])(
	'reloads after a save-time conflict or uncertain outcome, thrown=%s, without retrying',
	async (thrown) => {
		mocks.grants
			.mockResolvedValueOnce(recipientGrants())
			.mockResolvedValueOnce(recipientGrants('user-id', 'concurrent-revision'));
		if (thrown) {
			mocks.mutate.mockRejectedValueOnce(new Error('Connection lost'));
		} else {
			mocks.mutate.mockResolvedValueOnce({ errors: [{ message: 'Grant set changed' }] });
		}
		expect(await actions.default(event())).toMatchObject({
			status: 409,
			data: {
				assignments: [],
				expectedRevision: 'concurrent-revision',
				grantSnapshot: { revision: 'concurrent-revision' }
			}
		});
		expect(mocks.mutate).toHaveBeenCalledOnce();
		expect(mocks.grants).toHaveBeenCalledTimes(2);
	}
);

test('grant-read errors prevent a partial replacement', async () => {
	mocks.grants.mockResolvedValueOnce({ errors: [{ message: 'Unable to load all grants' }] });
	expect(await actions.default(event())).toMatchObject({
		status: 502,
		data: { error: 'Unable to load all grants' }
	});
	expect(mocks.mutate).not.toHaveBeenCalled();
});

test('a failed refresh after a mutation denial cannot reuse the old snapshot', async () => {
	mocks.mutate.mockResolvedValueOnce({ errors: [{ message: 'Denied after preflight' }] });
	mocks.grants
		.mockResolvedValueOnce(recipientGrants())
		.mockRejectedValueOnce(new Error('Read unavailable'));
	expect(await actions.default(event())).toMatchObject({
		status: 503,
		data: {
			assignments: [],
			grantSnapshot: undefined,
			error: 'Denied after preflight Unable to reload current assignments: Read unavailable'
		}
	});
	expect(mocks.mutate).toHaveBeenCalledOnce();
});

test('rejects an empty role selection before fetching or saving grants', async () => {
	expect(await actions.default(event({}, ['dev'], []))).toMatchObject({ status: 400 });
	expect(mocks.node).not.toHaveBeenCalled();
	expect(mocks.mutate).not.toHaveBeenCalled();
});

test('rejects repeated roles rather than silently dropping their settings', async () => {
	expect(
		await actions.default(event({}, ['dev'], ['role-id', 'role-id'], [{}, expires]))
	).toMatchObject({ status: 400, data: { error: 'Select each role only once.' } });
	expect(mocks.mutate).not.toHaveBeenCalled();
});

test.each([
	{ terms: { ...expires, localExpiry: '' }, error: 'Enter an expiry date and time.' },
	{
		terms: { ...expires, localExpiry: '2027-02-30T16:30' },
		error: 'Enter a valid expiry date and time.'
	},
	{ terms: { ...expires, timeZone: 'Not/AZone' }, error: 'The expiry time zone is invalid.' },
	{
		terms: { ...expires, localExpiry: '2027-03-28T02:30' },
		error: 'This time does not exist due to a clock change.'
	},
	{
		terms: { ...expires, localExpiry: '2026-12-01T11:00' },
		error: 'Expiry must be in the future.'
	},
	{
		terms: { conditionMode: 'guided', environments: [], labels: [] },
		error: 'Select an environment or add a label match.'
	},
	{
		terms: { conditionMode: 'advanced', advancedCondition: ' ' },
		error: 'Enter a CEL condition or choose No restrictions.'
	}
] satisfies { terms: Partial<RoleAssignment>; error: string }[])(
	'rejects incomplete or invalid settings for just one role: $error',
	async ({ terms, error }) => {
		expect(
			await actions.default(event({}, ['dev'], ['role-id', 'second-role'], [{}, terms]))
		).toMatchObject({
			status: 400,
			data: { error: expect.stringContaining(`Assignment 2: ${error}`) }
		});
		expect(mocks.mutate).not.toHaveBeenCalled();
	}
);
