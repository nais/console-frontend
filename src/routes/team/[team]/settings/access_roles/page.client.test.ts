import { flushSync, mount, tick, unmount, type ComponentProps } from 'svelte';
import { writable } from 'svelte/store';
import { afterEach, expect, test, vi } from 'vitest';
import {
	TeamAccessGrantsStore,
	TeamAccessPermissionsStore,
	UserInfoStore,
	type TeamAccessPermissions$result
} from '$houdini';
import AccessPage from './+page.svelte';

vi.mock('$app/state', () => ({
	page: { params: { team: 'example' }, url: new URL('http://localhost'), data: {}, state: {} }
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$houdini', () => ({
	TeamAccessPermissionsStore: class {},
	UserInfoStore: class {},
	TeamAccessGrantsStore: class {}
}));
type PageData = ComponentProps<typeof AccessPage>['data'];
let component: ReturnType<typeof AccessPage> | undefined;
afterEach(async () => {
	if (component) await unmount(component);
	component = undefined;
	document.body.replaceChildren();
});

test.each([true, false])(
	'shows a separate assignment action with manage approval=%s, never an inline form',
	async (allowed) => {
		const permissions: TeamAccessPermissions$result = {
			me: { __typename: 'User', id: 'caller-id' },
			viewerAccess: [
				{ permission: 'iam.bindings.read', allowed: true, decision: 'ALLOWED', preview: false },
				{
					permission: 'iam.bindings.manage',
					allowed,
					decision: allowed ? 'ALLOWED' : 'DENIED',
					preview: false
				}
			]
		};
		const data: Partial<PageData> = {
			teamSlug: 'example',
			grantDetails: {
				'role-id': {
					__typename: 'AccessRole',
					id: 'role-id',
					name: 'Valkey editor',
					permissions: [],
					grantScopes: [],
					manualGrantAllowed: true
				}
			},
			grantDetailErrors: [],
			UserInfo: Object.assign(
				new UserInfoStore(),
				writable({ data: { me: { __typename: 'User', id: 'caller-id' } } })
			),
			TeamAccessPermissions: Object.assign(
				new TeamAccessPermissionsStore(),
				writable({
					data: permissions,
					variables: { team: 'example' },
					errors: null,
					fetching: false
				})
			),
			TeamAccessGrants: Object.assign(
				new TeamAccessGrantsStore(),
				writable({
					data: {
						accessGrants: {
							nodes: [
								{
									id: 'grant-id',
									roleID: 'role-id',
									recipientID: null,
									repositoryName: 'example/repo',
									condition: null,
									expiresAt: null,
									managed: false
								}
							],
							pageInfo: { totalCount: 1 }
						}
					},
					errors: null
				})
			)
		};
		component = mount(AccessPage, {
			target: document.body,
			props: { data: data as PageData, params: { team: 'example' } }
		});
		flushSync();
		await tick();
		expect(document.querySelector('form')).toBeNull();
		expect([...document.querySelectorAll('th')].map((cell) => cell.textContent?.trim())).toEqual([
			'Recipient',
			'Role',
			'Condition',
			'Expires'
		]);
		expect([...document.querySelectorAll('td')].map((cell) => cell.textContent?.trim())).toEqual([
			'example/repo (repository)',
			'Valkey editor',
			'No condition',
			'No expiry'
		]);
		const action = [...document.querySelectorAll('a')].find(
			(link) => link.textContent?.trim() === 'Assign roles'
		)!;
		expect(action.getAttribute('href')).toBe(
			allowed ? '/team/example/settings/access_roles/assign' : null
		);
	}
);
