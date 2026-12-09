import type { WorkloadActionAccess$result } from '$houdini';
import type { LoadEvent } from '@sveltejs/kit';
import { readable } from 'svelte/store';
import { beforeEach, expect, it, vi } from 'vitest';
import { actionDisabledReason, checkActionAccess, loadActionAccess } from './actionAccess.js';

const mocks = vi.hoisted(() => ({
	load: vi.fn(),
	fetch: vi.fn()
}));

vi.mock('$houdini', () => ({
	load_WorkloadActionAccess: mocks.load,
	WorkloadActionAccessStore: class {
		fetch = mocks.fetch;
	},
	ViewerAccessDecision: {
		ALLOWED: 'ALLOWED',
		DENIED: 'DENIED',
		UNRESOLVED_ATTRIBUTES: 'UNRESOLVED_ATTRIBUTES'
	}
}));

function statuses(viewerAccess: WorkloadActionAccess$result['viewerAccess']) {
	return { data: { viewerAccess }, errors: null };
}

beforeEach(() => vi.resetAllMocks());

it('checks secret reveal independently of update and delete, without requesting values', async () => {
	mocks.load.mockResolvedValue({
		WorkloadActionAccess: readable(
			statuses([
				{
					permission: 'secrets.delete',
					allowed: false,
					decision: 'UNRESOLVED_ATTRIBUTES',
					availability: null
				},
				{ permission: 'secrets.update', allowed: false, decision: 'DENIED', availability: null },
				{
					permission: 'secrets.read_values',
					allowed: true,
					decision: 'ALLOWED',
					availability: null
				}
			])
		)
	});
	const permissions = ['secrets.read_values', 'secrets.update', 'secrets.delete'];
	const target = { teamSlug: 'team', environmentName: 'dev', resourceName: 'secret' };
	const access = await loadActionAccess({} as LoadEvent, target, permissions, 'on this secret');

	expect(mocks.load).toHaveBeenCalledWith(
		expect.objectContaining({
			variables: {
				checks: permissions.map((permission) => ({
					...target,
					permission,
					checkAvailability: false,
					requireDirectTeamGrant: false
				}))
			}
		})
	);
	expect(actionDisabledReason(access, 'secrets.read_values')).toBeUndefined();
	expect(actionDisabledReason(access, 'secrets.update')).toBe(
		'Requires secrets.update on this secret.'
	);
	expect(actionDisabledReason(access, 'secrets.delete')).toBe(
		'Unable to check permissions for this target.'
	);
});

it('checks the proposed labels against the exact resource, and refuses a mismatched reply', async () => {
	mocks.fetch.mockResolvedValue(
		statuses([
			{ permission: 'configs.delete', allowed: true, decision: 'ALLOWED', availability: null }
		])
	);
	const target = { targetID: 'config-id', proposedLabels: [{ key: 'scope', value: 'draft' }] };
	await expect(checkActionAccess(target, 'configs.update', 'for these labels')).resolves.toBe(
		'Unable to check permissions. Refresh to try again.'
	);
	expect(mocks.fetch).toHaveBeenCalledWith(
		expect.objectContaining({
			variables: {
				checks: [
					{
						...target,
						permission: 'configs.update',
						checkAvailability: false,
						requireDirectTeamGrant: false
					}
				]
			}
		})
	);
});
