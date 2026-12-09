import { beforeEach, expect, test, vi } from 'vitest';
import type { RecipientAccessGrants$result } from '$houdini';
import {
	loadRecipientGrants,
	loadTeamRecipientGrants,
	manualGrantSelections,
	type RecipientGrantSnapshot
} from './recipientGrants';

const mocks = vi.hoisted(() => ({ fetch: vi.fn(), fetchAudience: vi.fn() }));
vi.mock('$houdini', () => ({
	AudienceAccessGrantsStore: class {
		fetch = mocks.fetchAudience;
	},
	RecipientAccessGrantsStore: class {
		fetch = mocks.fetch;
	}
}));

const grant = (
	id: string,
	assignmentSource: RecipientGrantSnapshot['grants'][number]['assignmentSource'] = 'DIRECT'
) => ({
	id,
	roleID: `role-${id}`,
	condition: null,
	expiresAt: null,
	managed: assignmentSource !== 'DIRECT',
	assignmentSource
});
function page(
	__typename: 'User' | 'ServiceAccount',
	revision: string | null,
	grants: RecipientGrantSnapshot['grants'],
	next: string | null = null
): { data: RecipientAccessGrants$result; errors: null } {
	return {
		data: {
			node: {
				__typename,
				id: 'recipient',
				accessGrants: {
					revision,
					edges: grants.map((node) => ({ node })),
					pageInfo: { hasNextPage: next !== null, endCursor: next }
				}
			}
		},
		errors: null
	};
}

beforeEach(() => vi.resetAllMocks());

test.each([
	{ type: 'User' as const, team: 'example' },
	{ type: 'ServiceAccount' as const, team: 'example' },
	{ type: 'User' as const, team: undefined },
	{ type: 'ServiceAccount' as const, team: undefined }
])('reads every $type grant page in scope $team', async ({ type, team }) => {
	mocks.fetch
		.mockResolvedValueOnce(page(type, 'revision', [grant('first')], 'next'))
		.mockResolvedValueOnce(page(type, 'revision', [grant('last')]));
	const snapshot = await loadRecipientGrants('recipient', team);
	expect(snapshot).toMatchObject({
		recipientID: 'recipient',
		teamSlug: team,
		revision: 'revision',
		grants: [grant('first'), grant('last')]
	});
	expect(mocks.fetch).toHaveBeenCalledTimes(2);
	for (const [request] of mocks.fetch.mock.calls) {
		expect(request.policy).toBe('NetworkOnly');
		if (team) {
			expect(request.variables).toMatchObject({
				userFilter: { teamSlug: team },
				serviceAccountFilter: { teamSlug: team }
			});
		} else {
			expect(request.variables).not.toHaveProperty('userFilter');
			expect(request.variables).not.toHaveProperty('serviceAccountFilter');
		}
	}
	expect(mocks.fetch.mock.calls[1][0].variables.after).toBe('next');
});

test('discards all accumulated pages and reloads when the revision changes', async () => {
	mocks.fetch
		.mockResolvedValueOnce(page('User', 'old', [grant('discard')], 'next'))
		.mockResolvedValueOnce(page('User', 'new', [grant('last')]))
		.mockResolvedValueOnce(page('User', 'new', [grant('first')], 'next'))
		.mockResolvedValueOnce(page('User', 'new', [grant('last')]));
	const snapshot = await loadRecipientGrants('recipient', 'example');
	expect(snapshot.revision).toBe('new');
	expect(snapshot.grants.map((grant) => grant.id)).toEqual(['first', 'last']);
	expect(mocks.fetch.mock.calls.map(([request]) => request.variables.after)).toEqual([
		undefined,
		'next',
		undefined,
		'next'
	]);
});

test('reads all grants in the selected team and audience with a consistent revision', async () => {
	const audiencePage = (
		revision: string,
		nodes: RecipientGrantSnapshot['grants'],
		next: string | null = null
	) => ({
		data: {
			accessGrants: {
				revision,
				edges: nodes.map((node) => ({ node })),
				pageInfo: { hasNextPage: next !== null, endCursor: next }
			}
		}
	});
	const managed = grant('managed', 'TEAM_MEMBERSHIP');
	const editable = grant('editable');
	mocks.fetchAudience
		.mockResolvedValueOnce(audiencePage('old', [grant('discard')], 'next'))
		.mockResolvedValueOnce(audiencePage('current', [editable]))
		.mockResolvedValueOnce(audiencePage('current', [managed], 'next'))
		.mockResolvedValueOnce(audiencePage('current', [editable]));

	const snapshot = await loadTeamRecipientGrants({ audience: 'TEAM_MEMBERS' }, 'example');
	expect(snapshot).toEqual({ revision: 'current', grants: [managed, editable] });
	expect(mocks.fetch).not.toHaveBeenCalled();
	expect(mocks.fetchAudience.mock.calls.map(([request]) => request)).toEqual(
		[undefined, 'next', undefined, 'next'].map((after) => ({
			policy: 'NetworkOnly',
			blocking: true,
			variables: { team: 'example', audience: 'TEAM_MEMBERS', ...(after ? { after } : {}) }
		}))
	);
});

test('retains existing IDs and explicit terms while excluding managed grants', async () => {
	const expiresAt = new Date('2027-01-01T10:00:00Z');
	const manual = { ...grant('manual'), condition: 'resource.environment == "dev"', expiresAt };
	mocks.fetch.mockResolvedValueOnce(
		page('ServiceAccount', 'revision', [manual, grant('unrestricted'), grant('managed', 'MANAGED')])
	);
	expect(manualGrantSelections(await loadRecipientGrants('recipient'))).toEqual([
		{
			grantID: manual.id,
			roleID: manual.roleID,
			condition: manual.condition,
			expiresAt
		},
		{
			grantID: 'unrestricted',
			roleID: 'role-unrestricted',
			condition: null,
			expiresAt: null
		}
	]);
});

test.each([
	{ result: { data: null, errors: [{ message: 'Read denied' }] }, message: 'Read denied' },
	{ result: page('User', null, []), message: 'revision' },
	{
		result: {
			data: {
				node: {
					__typename: 'User',
					id: 'recipient',
					accessGrants: {
						revision: 'revision',
						edges: [],
						pageInfo: { hasNextPage: true, endCursor: null }
					}
				}
			}
		},
		message: 'every page'
	},
	{ result: { data: { node: null } }, message: 'selected user or service account' }
])('rejects unusable snapshots: $message', async ({ result, message }) => {
	mocks.fetch.mockResolvedValueOnce(result);
	await expect(loadRecipientGrants('recipient')).rejects.toThrow(message);
});

test('fails explicitly instead of approving a repeatedly changing grant set', async () => {
	for (let attempt = 0; attempt < 3; attempt++) {
		mocks.fetch
			.mockResolvedValueOnce(page('User', `revision-${attempt}`, [], 'next'))
			.mockResolvedValueOnce(page('User', `revision-${attempt + 1}`, []));
	}
	await expect(loadRecipientGrants('recipient')).rejects.toThrow('keep changing');
});

test('does not accept an incomplete snapshot when pagination stops making progress', async () => {
	mocks.fetch
		.mockResolvedValueOnce(page('User', 'revision', [grant('first')], 'next'))
		.mockResolvedValueOnce(page('User', 'revision', [grant('first')], 'next'));
	await expect(loadRecipientGrants('recipient')).rejects.toThrow('every page');
});
