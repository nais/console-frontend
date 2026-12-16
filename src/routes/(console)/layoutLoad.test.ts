import { UserInfoStore, load_UserInfo } from '$houdini';
import { get, readable } from 'svelte/store';
import { vi } from 'vitest';
import { load } from './+layout.js';

vi.mock('$app/env', () => ({ browser: false, dev: false }));
vi.mock('$app/environment', () => ({ browser: false, building: false }));
vi.mock('$houdini', async (importOriginal) => ({
	...(await importOriginal<typeof import('$houdini')>()),
	load_UserInfo: vi.fn()
}));

function userInfo(isAdmin: boolean, typename = 'User') {
	const store = new UserInfoStore();
	return Object.assign(
		store,
		readable({ ...get(store), data: { me: { __typename: typename, id: 'alice', isAdmin } } })
	);
}

function layoutEvent(fetch = vi.fn<typeof globalThis.fetch>()) {
	type LoadEvent = Parameters<typeof load>[0];
	const event: Pick<LoadEvent, 'data' | 'url' | 'parent' | 'fetch'> = {
		data: null,
		url: new URL('http://localhost/'),
		parent: async () => ({
			tenantName: 'test',
			githubOrganization: 'test',
			meta: {},
			legacyDeployDisabled: false,
			holidaySeason: false,
			holidayThemeDisabled: false,
			theme: 'light',
			userAgent: ''
		}),
		fetch
	};
	return event as LoadEvent;
}

test.each([
	[false, 'User'],
	[true, 'ServiceAccount']
])('does not request reconciler status for %s / %s', async (isAdmin, typename) => {
	vi.mocked(load_UserInfo).mockResolvedValue({ UserInfo: userInfo(isAdmin, typename) });
	const event = layoutEvent();

	const result = await load(event);

	expect(event.fetch).not.toHaveBeenCalled();
	expect(result.reconcilerStatus).toEqual({ owner: null, confirmed: null, error: null });
});

test('confirms admin status with one request through the route fetch', async () => {
	vi.mocked(load_UserInfo).mockResolvedValue({ UserInfo: userInfo(true) });
	const event = layoutEvent(
		vi.fn().mockResolvedValue(
			Response.json({
				data: { reconcilers: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } } }
			})
		)
	);

	const result = await load(event);

	expect(event.fetch).toHaveBeenCalledTimes(1);
	expect(result.reconcilerStatus).toEqual({
		owner: '["test","alice"]',
		confirmed: { hasErrors: false, startedAt: expect.any(Number), checkedAt: expect.any(Number) },
		error: null
	});
});
