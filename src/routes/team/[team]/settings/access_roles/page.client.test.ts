import { flushSync, mount, tick, unmount, type ComponentProps } from 'svelte';
import { writable } from 'svelte/store';
import { afterEach, expect, test, vi } from 'vitest';
import {
	TeamAccessGrantsStore,
	TeamAccessPermissionsStore,
	UserInfoStore,
	type TeamAccessGrants$result,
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

type Grant = TeamAccessGrants$result['accessGrants']['nodes'][number];
const grant: Grant = {
	id: 'grant-id',
	roleID: 'role-id',
	recipientID: null,
	repositoryName: 'example/repo',
	condition: null,
	expiresAt: null,
	createdAt: new Date('2026-01-01T10:00:00Z'),
	managed: false
};

async function renderPage(allowed: boolean, grants: Grant[] = [grant]) {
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
				data: { accessGrants: { nodes: grants, pageInfo: { totalCount: grants.length } } },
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
}

test.each([true, false])(
	'shows a separate assignment action with manage approval=%s, never an inline form',
	async (allowed) => {
		await renderPage(allowed);
		expect(document.querySelector('form')).toBeNull();
		const action = [...document.querySelectorAll('a')].find(
			(link) => link.textContent?.trim() === 'Assign roles'
		)!;
		expect(action.getAttribute('href')).toBe(
			allowed ? '/team/example/settings/access_roles/assign' : null
		);
	}
);

test('shows condition and expiry indicators without exposing the grant details in the list', async () => {
	const condition = 'resource.environment == "dev"';
	const expiresAt = new Date('2027-01-01T10:00:00Z');
	await renderPage(true, [
		grant,
		{ ...grant, id: 'conditional', condition },
		{ ...grant, id: 'expiring', expiresAt },
		{ ...grant, id: 'conditional-expiring', condition, expiresAt, managed: true }
	]);

	const list = document.querySelector('ul[role="list"]')!;
	const links = [...list.querySelectorAll('li > a')];
	expect(links.map((link) => link.getAttribute('href'))).toEqual([
		'/team/example/settings/access_roles/grant-id',
		'/team/example/settings/access_roles/conditional',
		'/team/example/settings/access_roles/expiring',
		'/team/example/settings/access_roles/conditional-expiring'
	]);
	expect(links[0].querySelector('h3')?.textContent?.trim()).toBe('Valkey editor');
	expect(links[0].textContent).toContain('example/repo (repository)');
	expect(links[0].textContent).toContain('No restrictions');
	expect(links[1].textContent).toContain('Conditional');
	expect(links[1].textContent).not.toContain('Expires');
	expect(links[2].textContent).toContain('Expires');
	expect(links[2].textContent).not.toContain('Conditional');
	expect(links[3].textContent).toContain('Conditional');
	expect(links[3].textContent).toContain('Expires');
	expect(links[3].textContent).toContain('Managed');
	expect(list.textContent).not.toContain(condition);
	expect(list.querySelector('time')).toBeNull();
});

test('keeps the collection header, assignment action and empty state when there are no grants', async () => {
	await renderPage(true, []);
	const heading = document.querySelector('h2');
	expect(heading?.textContent?.trim()).toBe('Current team grants');
	expect(heading?.parentElement?.textContent).toContain('0');
	expect(document.querySelector('header a')?.textContent?.trim()).toBe('Assign roles');
	expect(document.body.textContent).toContain('No current grants have been issued on this team.');
});
