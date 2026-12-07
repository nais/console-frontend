import { beforeEach, expect, test, vi } from 'vitest';
import { actions } from './+page.server';
import { grantAssignment } from '../../grantTerms';

const mocks = vi.hoisted(() => ({ detail: vi.fn(), snapshot: vi.fn(), mutate: vi.fn() }));
vi.mock('$houdini', () => ({ graphql: () => ({ mutate: mocks.mutate }) }));
vi.mock('../../teamGrant', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../teamGrant')>()),
	loadTeamGrant: mocks.detail
}));
vi.mock('../../recipientGrants', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../recipientGrants')>()),
	loadRecipientGrants: mocks.snapshot
}));
const expiresAt = new Date('2099-01-02T03:04:05Z');
const edited = { id: 'edited', roleID: 'role-id', condition: 'true', expiresAt, managed: false };
const other = { ...edited, id: 'other', condition: 'false' };
const managed = { ...other, id: 'managed', managed: true };
const snapshot = {
	recipientID: 'user-id',
	teamSlug: 'team-a',
	revision: 'v1',
	grants: [edited, other, managed]
};
const detail = {
	canEdit: true,
	role: { id: 'role-id' },
	recipient: { id: 'user-id' },
	environments: ['dev']
};
function event(overrides: Record<string, string> = {}) {
	const form = new URLSearchParams({
		revision: 'v1',
		roleID: 'ignored-role-id',
		recipientID: 'ignored-recipient-id',
		'assignment.0.conditionMode': 'advanced',
		'assignment.0.advancedCondition': 'resource.environment == "dev"',
		'assignment.0.expiryMode': 'at',
		'assignment.0.localExpiry': '2099-01-02T03:04',
		'assignment.0.timeZone': 'UTC',
		...overrides
	});
	return {
		params: { team: 'team-a', grantID: 'edited' },
		request: new Request('http://localhost', { method: 'POST', body: form })
	} as Parameters<typeof actions.default>[0];
}
beforeEach(() => {
	vi.resetAllMocks();
	mocks.detail.mockResolvedValue(detail);
	mocks.snapshot.mockResolvedValue(snapshot);
	mocks.mutate.mockResolvedValue({
		data: { setAccessGrants: { recipient: { id: 'user-id' }, grants: { revision: 'v2' } } }
	});
});

test('prefills the condition and expiry as entered in UTC', () => {
	expect(grantAssignment(edited)).toMatchObject({
		conditionMode: 'advanced',
		advancedCondition: 'true',
		expiryMode: 'at',
		localExpiry: '2099-01-02T03:04',
		timeZone: 'UTC'
	});
});

test('updates only the selected grant and preserves other grants and unchanged expiry precision', async () => {
	const request = event();
	await expect(actions.default(request)).rejects.toMatchObject({
		status: 303,
		location: '/team/team-a/settings/access_roles/edited'
	});
	expect(mocks.mutate).toHaveBeenCalledWith(
		{
			input: {
				teamSlug: 'team-a',
				recipientID: 'user-id',
				expectedRevision: 'v1',
				grants: [
					{
						grantID: 'edited',
						roleID: 'role-id',
						condition: 'resource.environment == "dev"',
						expiresAt
					},
					{ grantID: 'other', roleID: 'role-id', condition: 'false', expiresAt }
				]
			}
		},
		{ event: request }
	);
});

test('can remove both restrictions from the selected grant', async () => {
	await expect(
		actions.default(
			event({ 'assignment.0.conditionMode': 'none', 'assignment.0.expiryMode': 'never' })
		)
	).rejects.toMatchObject({ status: 303 });
	expect(mocks.mutate.mock.calls[0][0].input.grants[0]).toMatchObject({
		condition: null,
		expiresAt: null
	});
});

test('rejects stale forms without saving', async () => {
	await expect(actions.default(event({ revision: 'old-revision' }))).resolves.toMatchObject({
		status: 409,
		data: { stale: true }
	});
	expect(mocks.mutate).not.toHaveBeenCalled();
});

test('detects an edit made between reading the snapshot and saving', async () => {
	mocks.snapshot
		.mockResolvedValueOnce(snapshot)
		.mockResolvedValueOnce({ ...snapshot, revision: 'v3' });
	mocks.mutate.mockResolvedValue({ errors: [{ message: 'Conflict' }] });
	await expect(actions.default(event())).resolves.toMatchObject({
		status: 409,
		data: { stale: true }
	});
});

test('rejects the POST if editing is not allowed', async () => {
	mocks.detail.mockResolvedValue({ ...detail, canEdit: false });
	await expect(actions.default(event())).rejects.toMatchObject({ status: 403 });
	expect(mocks.snapshot).not.toHaveBeenCalled();
	expect(mocks.mutate).not.toHaveBeenCalled();
});
