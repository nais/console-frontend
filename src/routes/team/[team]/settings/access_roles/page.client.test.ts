import { flushSync, mount, tick, unmount, type ComponentProps } from 'svelte';
import { writable } from 'svelte/store';
import { afterEach, expect, test, vi } from 'vitest';
import {
	TeamAccessGrantSubjectsStore,
	TeamAccessPermissionsStore,
	UserInfoStore,
	type TeamAccessGrantSubjects$result,
	type TeamAccessPermissions$result
} from '$houdini';
import AccessPage from './+page.svelte';

vi.mock('$app/state', () => ({
	page: { params: { team: 'example' }, url: new URL('http://localhost'), data: {}, state: {} }
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
const { fetchSubjectGrants, loadAccessNode } = vi.hoisted(() => ({
	fetchSubjectGrants: vi.fn(),
	loadAccessNode: vi.fn()
}));
vi.mock('$houdini', () => ({
	TeamAccessPermissionsStore: class {},
	UserInfoStore: class {},
	TeamAccessGrantSubjectsStore: class {},
	TeamAccessSubjectGrantsStore: class {
		fetch = fetchSubjectGrants;
	},
	load_TeamAccessNode: loadAccessNode
}));
type PageData = ComponentProps<typeof AccessPage>['data'];
let component: ReturnType<typeof AccessPage> | undefined;
afterEach(async () => {
	if (component) await unmount(component);
	component = undefined;
	document.body.replaceChildren();
	fetchSubjectGrants.mockReset();
	loadAccessNode.mockReset();
});

type Subject = TeamAccessGrantSubjects$result['team']['accessGrantSubjects']['nodes'][number];
type Grant = Subject['grants']['nodes'][number];
const grant: Grant = {
	id: 'grant-id',
	roleID: 'role-id',
	condition: null,
	expiresAt: null,
	managed: false
};

function grantPage(nodes: Grant[], nextCursor: string | null = null): Subject['grants'] {
	return {
		nodes,
		pageInfo: { hasNextPage: !!nextCursor, endCursor: nextCursor },
		' $fragments': { AccessGrantListPage: {} }
	};
}

const repo: Subject = {
	id: 'repo-subject',
	recipientID: null,
	audience: null,
	repositoryName: 'example/repo',
	grants: grantPage([grant])
};

const user: Subject = {
	...repo,
	id: 'user-subject',
	recipientID: 'user-id',
	repositoryName: null
};
const members: Subject = {
	...repo,
	id: 'members-subject',
	audience: 'TEAM_MEMBERS',
	repositoryName: null,
	grants: grantPage([{ ...grant, id: 'managed-members', managed: true }])
};

const roleDetails = Object.fromEntries(
	[
		['role-id', 'Valkey editor'],
		['secret-role-id', 'Secret viewer'],
		['deploy-role-id', 'Deployment viewer'],
		['app-role-id', 'Application editor']
	].map(([id, name]) => [
		id,
		{
			__typename: 'AccessRole' as const,
			id,
			name,
			permissions: [],
			grantScopes: [],
			manualGrantAllowed: true
		}
	])
);

async function renderPage(allowed: boolean, subjects: Subject[] = [repo]) {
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
			...roleDetails,
			'user-id': {
				__typename: 'User',
				id: 'user-id',
				name: 'Ada Example',
				email: 'ada@example.com'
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
		TeamAccessGrantSubjects: Object.assign(
			new TeamAccessGrantSubjectsStore(),
			writable({
				data: {
					team: {
						accessGrantSubjects: { nodes: subjects, pageInfo: { totalCount: subjects.length } }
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
}

test.each([true, false])(
	'shows a separate assignment action with manage approval=%s, never an inline form',
	async (allowed) => {
		await renderPage(allowed, [user, members, repo]);
		expect(document.querySelector('form')).toBeNull();
		const action = [...document.querySelectorAll('a')].find(
			(link) => link.textContent?.trim() === 'Assign roles'
		)!;
		expect(action.getAttribute('href')).toBe(
			allowed ? '/team/example/settings/access_roles/assign' : null
		);
		expect(
			[...document.querySelectorAll('a')]
				.filter((link) => link.textContent?.includes('Edit roles'))
				.map((link) => link.getAttribute('href'))
		).toEqual(
			allowed
				? [
						'/team/example/settings/access_roles/recipients/user-id/edit',
						'/team/example/settings/access_roles/recipients/TEAM_MEMBERS/edit'
					]
				: []
		);
	}
);

test('shows condition and expiry indicators only on the affected roles', async () => {
	await renderPage(true, [
		{
			...user,
			grants: grantPage([
				grant,
				{
					...grant,
					id: 'conditional',
					roleID: 'secret-role-id',
					condition: 'resource.environment == "dev"'
				},
				{
					...grant,
					id: 'expiring',
					roleID: 'app-role-id',
					expiresAt: new Date('2027-01-01T10:00:00Z')
				}
			])
		}
	]);

	const roles = document.querySelectorAll('[aria-label="Roles for Ada Example"] li');
	expect([...roles].map((role) => role.textContent?.trim())).toEqual([
		'Valkey editor',
		'Secret viewer (Conditional)',
		'Application editor (Expires)'
	]);
	expect([...roles].some((role) => role.querySelector('.sr-only'))).toBe(false);
});

test('summarizes repeated grants as one role and indicates when only some grants are restricted', async () => {
	const condition = 'resource.environment == "dev"';
	const expiresAt = new Date('2027-01-01T10:00:00Z');
	await renderPage(true, [
		{
			...repo,
			grants: grantPage([
				grant,
				{ ...grant, id: 'conditional', condition },
				{ ...grant, id: 'expiring', expiresAt },
				{ ...grant, id: 'conditional-expiring', condition, expiresAt, managed: true }
			])
		}
	]);

	const list = document.querySelector('[aria-label="Roles for example/repo (repository)"]')!;
	expect(list.querySelectorAll('li')).toHaveLength(1);
	expect(list.querySelectorAll('a')).toHaveLength(0);
	expect(list.textContent).toContain('Valkey editor');
	expect(list.querySelector('.role-restrictions:not(.sr-only)')?.textContent?.trim()).toBe(
		'(Some grants: Conditional, Expires)'
	);
	expect(list.querySelector('[title="Some grants are managed"]')).not.toBeNull();
	expect(list.textContent).not.toContain(condition);
	expect(list.querySelector('time')).toBeNull();
});

test('labels audience grants even though they have no individual recipient', async () => {
	const audiences = [
		['TEAM_OWNERS', 'Team owners'],
		['TEAM_MEMBERS', 'Team members'],
		['ALL_USERS', 'All signed-in users']
	] as const;
	await renderPage(
		true,
		audiences.map(([audience]) => ({
			...repo,
			id: audience,
			audience,
			repositoryName: null,
			grants: grantPage([{ ...grant, id: `${audience}-grant` }])
		}))
	);

	const headings = [...document.querySelectorAll('h3')].map((heading) =>
		heading.textContent?.trim()
	);
	expect(headings).toEqual(audiences.map(([, label]) => label));
	expect(document.body.textContent).not.toContain('Recipient unavailable');
	const links = [...document.querySelectorAll('a')].filter((link) =>
		link.textContent?.includes('Edit roles')
	);
	expect(links.map((link) => [link.getAttribute('href'), link.getAttribute('aria-label')])).toEqual(
		audiences.map(([audience, label]) => [
			`/team/example/settings/access_roles/recipients/${audience}/edit`,
			`Edit roles for ${label}`
		])
	);
});

test('lists a user once with their roles and only one link to the recipient editor', async () => {
	await renderPage(true, [
		{
			...user,
			grants: grantPage([grant, { ...grant, id: 'secret-grant', roleID: 'secret-role-id' }])
		},
		{ ...repo, grants: grantPage([{ ...grant, id: 'repo-grant' }]) }
	]);

	const headings = [...document.querySelectorAll('h3')].map((heading) =>
		heading.textContent?.trim()
	);
	expect(headings).toEqual(['Ada Example', 'example/repo (repository)']);
	expect(document.querySelector('header')?.textContent).toContain('2');
	expect(document.body.textContent).toContain('ada@example.com');

	const roles = document.querySelector('[aria-label="Roles for Ada Example"]')!;
	expect(roles.textContent).toContain('Valkey editor');
	expect(roles.textContent).toContain('Secret viewer');
	expect(roles.closest('ul[role="list"] > li')?.querySelectorAll('a')).toHaveLength(1);
	expect(roles.querySelectorAll('a')).toHaveLength(0);
});

function button(text: string) {
	return [...document.querySelectorAll('button')].find((button) =>
		button.textContent?.includes(text)
	)!;
}

test('shows only three roles until the recipient’s list is expanded', async () => {
	await renderPage(true, [
		{
			...user,
			grants: grantPage(
				Object.keys(roleDetails).map((roleID, index) => ({
					...grant,
					id: `grant-${index}`,
					roleID
				}))
			)
		}
	]);
	const roles = document.querySelector('[aria-label="Roles for Ada Example"]')!;
	const toggle = button('Show more roles');
	expect(roles.querySelectorAll('li')).toHaveLength(3);
	expect(roles.textContent).not.toContain('Application editor');
	expect(toggle.getAttribute('aria-expanded')).toBe('false');
	toggle.click();
	await tick();
	expect(roles.textContent).toContain('Application editor');
	expect(toggle.getAttribute('aria-expanded')).toBe('true');
	toggle.click();
	await tick();
	expect(roles.textContent).not.toContain('Application editor');
	expect(toggle.getAttribute('aria-expanded')).toBe('false');
});

test('loads another page of roles under the same recipient', async () => {
	fetchSubjectGrants.mockResolvedValue({
		data: {
			node: {
				__typename: 'AccessGrantSubject',
				id: user.id,
				grants: grantPage([{ ...grant, id: 'job-grant', roleID: 'job-role-id' }])
			}
		}
	});
	loadAccessNode.mockResolvedValue({
		TeamAccessNode: writable({
			data: { node: { __typename: 'AccessRole', id: 'job-role-id', name: 'Job editor' } }
		})
	});
	await renderPage(true, [{ ...user, grants: grantPage([grant], 'role-cursor') }]);
	button('Show more roles').click();
	await tick();
	const loadMore = button('Load more roles');
	loadMore.click();
	await vi.waitFor(() => {
		const roles = document.querySelector('[aria-label="Roles for Ada Example"]')!;
		expect(roles.textContent).toContain('Job editor');
		expect(roles.textContent).toContain('Valkey editor');
		expect(document.body.contains(loadMore)).toBe(false);
	});
	expect(fetchSubjectGrants).toHaveBeenCalledExactlyOnceWith({
		variables: { id: user.id, after: 'role-cursor' },
		blocking: true
	});
	expect(loadAccessNode).toHaveBeenCalledExactlyOnceWith({
		variables: { id: 'job-role-id' },
		blocking: true
	});
	expect(document.querySelectorAll('h3')).toHaveLength(1);
});

test('keeps the collection header, assignment action and empty state when there are no grants', async () => {
	await renderPage(true, []);
	const heading = document.querySelector('h2');
	expect(heading?.textContent?.trim()).toBe('Team grant recipients');
	expect(heading?.parentElement?.textContent).toContain('0');
	expect(document.querySelector('header a')?.textContent?.trim()).toBe('Assign roles');
	expect(document.body.textContent).toContain('No current grants have been issued on this team.');
});
