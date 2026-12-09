import { flushSync, mount, tick, unmount, type ComponentProps } from 'svelte';
import { writable } from 'svelte/store';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { goto } from '$app/navigation';
import { page } from '$app/state';
import {
	TeamAccessGrantSubjectsStore,
	TeamAccessPermissionsStore,
	UserInfoStore,
	type TeamAccessGrantSubjects$result,
	type TeamAccessPermissions$result
} from '$houdini';
import AccessPage from './+page.svelte';
import { grantSubjectFilters } from './grantSubjectFilters';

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
beforeEach(() => {
	vi.stubGlobal('matchMedia', () => ({
		matches: true,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	}));
});
afterEach(async () => {
	if (component) await unmount(component);
	component = undefined;
	document.body.replaceChildren();
	fetchSubjectGrants.mockReset();
	loadAccessNode.mockReset();
	vi.mocked(goto).mockReset();
	vi.unstubAllGlobals();
	page.url.search = '';
});

type Subject =
	TeamAccessGrantSubjects$result['team']['accessGrantSubjects']['edges'][number]['node'];
type Grant = Subject['grants']['edges'][number]['node'];
const grant: Grant = {
	id: 'grant-id',
	roleID: 'role-id',
	condition: null,
	expiresAt: null,
	managed: false
};

function grantPage(nodes: Grant[], nextCursor: string | null = null): Subject['grants'] {
	return {
		edges: nodes.map((node) => ({ node })),
		pageInfo: { hasNextPage: !!nextCursor, endCursor: nextCursor },
		' $fragments': { AccessGrantListPage: {} }
	};
}

const repo: Subject = {
	id: 'repo-subject',
	scope: 'TEAM',
	recipient: null,
	audience: null,
	repositoryName: 'example/repo',
	grants: grantPage([grant])
};

const user: Subject = {
	...repo,
	id: 'user-subject',
	recipient: { __typename: 'User', id: 'user-id', name: 'Ada Example', email: 'ada@example.com' },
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

async function renderPage(
	allowed: boolean,
	subjects: Subject[] = [repo],
	connection: Partial<TeamAccessGrantSubjects$result['team']['accessGrantSubjects']> = {},
	access: Pick<PageData, 'canReadInherited' | 'inheritance'> = {
		canReadInherited: false,
		inheritance: 'TEAM_ONLY'
	}
) {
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
		...access,
		teamSlug: 'example',
		filters: grantSubjectFilters(page.url.searchParams, Date.parse('2027-01-01T10:00:00Z')),
		roleSearch: page.url.searchParams.get('roleSearch') ?? '',
		grantDetails: roleDetails,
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
						accessGrantSubjects: {
							edges: subjects.map((node) => ({ cursor: node.id, node })),
							pageInfo: { totalCount: subjects.length },
							...connection
						}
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
		expect(document.querySelector('label:has(select)')).toBeNull();
		expect(document.querySelector('form:not([role="search"])')).toBeNull();
		const action = [...document.querySelectorAll('a')].find(
			(link) => link.textContent?.trim() === 'Assign role'
		)!;
		expect(action.getAttribute('href')).toBe(
			allowed ? '/team/example/settings/access_roles/assign' : null
		);
		expect(
			[...document.querySelectorAll('a')]
				.filter((link) => link.textContent?.includes('Edit assignments'))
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

test.each([
	['TEAM_ONLY', 'include', 'include'],
	['INCLUDE_INHERITED', 'only', 'only'],
	['INHERITED_ONLY', '', null]
] as const)(
	'changes assignment scope from %s without carrying cursors over',
	async (inheritance, value, expected) => {
		page.url.search =
			'?inheritance=old&q=Ada&after=old&before=old&roleAfter=old&roleBefore=old&selectedRoleAfter=old&selectedRoleBefore=old';
		await renderPage(true, [], {}, { canReadInherited: true, inheritance });
		const select = [...document.querySelectorAll('label')].find(
			(label) => label.textContent?.trim() === 'Assignment scope'
		)?.control as HTMLSelectElement;
		expect([...select.options].map(({ text }) => text)).toEqual([
			'Team only',
			'Include inherited',
			'Inherited only'
		]);
		select.value = value;
		select.dispatchEvent(new Event('change', { bubbles: true }));
		expect(goto).toHaveBeenCalledOnce();
		const params = new URLSearchParams(vi.mocked(goto).mock.calls[0][0].toString().slice(1));
		expect(Object.fromEntries(params)).toEqual(
			expected ? { q: 'Ada', inheritance: expected } : { q: 'Ada' }
		);
	}
);

test('labels the inherited row for a shared recipient and only lets users edit the team row', async () => {
	const inherited: Subject = {
		...user,
		id: 'inherited-subject',
		scope: 'TENANT',
		grants: grantPage([
			{ ...grant, id: 'inherited', condition: 'resource.environment == "dev"' },
			{ ...grant, id: 'inherited-secret', roleID: 'secret-role-id' }
		])
	};
	await renderPage(
		true,
		[user, inherited],
		{},
		{
			canReadInherited: true,
			inheritance: 'INCLUDE_INHERITED'
		}
	);
	const rows = [...document.querySelectorAll('.subject-list > li')];
	expect(rows.map((row) => row.querySelector('h3')?.textContent?.trim())).toEqual([
		'Ada Example',
		'Ada Example'
	]);
	const [teamRow, inheritedRow] = rows;
	const roleLabels = (row: Element) =>
		[...row.querySelectorAll('[aria-label="Roles for Ada Example"] li')].map((role) =>
			role.textContent?.replace(/\s+/g, ' ').trim()
		);
	expect(roleLabels(teamRow)).toEqual(['Valkey editor']);
	expect(roleLabels(inheritedRow)).toEqual(['Valkey editor (Conditional)', 'Secret viewer']);
	expect(teamRow.textContent).not.toContain('Inherited from tenant');
	expect(inheritedRow.textContent?.match(/Inherited from tenant/g)).toHaveLength(1);
	expect(
		teamRow.querySelector('[aria-label="Edit assignments for Ada Example"]')?.getAttribute('href')
	).toBe('/team/example/settings/access_roles/recipients/user-id/edit');
	expect(inheritedRow.querySelector('a')).toBeNull();
});

test('labels an inherited row even before any roles are loaded', async () => {
	await renderPage(
		true,
		[{ ...user, scope: 'TENANT', grants: grantPage([], 'role-cursor') }],
		{},
		{ canReadInherited: true, inheritance: 'INHERITED_ONLY' }
	);
	const row = document.querySelector('.subject-list > li')!;
	expect(row.textContent).toContain('Inherited from tenant');
	expect(row.querySelector('a')).toBeNull();
	expect(row.querySelector('button')?.textContent).toContain('Load more roles');
});

test('shows inline user and service account identities alongside groups and repositories', async () => {
	await renderPage(true, [
		user,
		{
			...repo,
			id: 'service-subject',
			recipient: { __typename: 'ServiceAccount', id: 'service-id', name: 'Build agent' },
			repositoryName: null
		},
		members,
		repo
	]);
	const headings = [...document.querySelectorAll('.subject-list h3')].map((heading) =>
		heading.textContent?.trim()
	);
	expect(headings).toEqual([
		'Ada Example',
		'Build agent (service account)',
		'Regular team members',
		'example/repo (repository)'
	]);
	expect(document.body.textContent).toContain('ada@example.com');
	expect(
		document
			.querySelector('[aria-label="Edit assignments for Build agent (service account)"]')
			?.getAttribute('href')
	).toBe('/team/example/settings/access_roles/recipients/service-id/edit');
});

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
	expect([...roles].map((role) => role.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
		'Valkey editor',
		'Secret viewer (Conditional)',
		'Application editor (Expires)'
	]);
	expect([...roles].some((role) => role.querySelector('.sr-only'))).toBe(false);
});

test('highlights only roles with a single matching grant and keeps the other roles visible', async () => {
	page.url.search = '?source=manual&conditional=true&expiring=true';
	const condition = 'resource.environment == "dev"';
	const expiresAt = new Date('2027-01-15T10:00:00Z');
	await renderPage(true, [
		{
			...user,
			grants: grantPage([
				{ ...grant, condition },
				{ ...grant, id: 'editor-expiry', expiresAt },
				{
					...grant,
					id: 'managed-match',
					condition,
					expiresAt,
					managed: true
				},
				{ ...grant, id: 'viewer-match', roleID: 'secret-role-id', condition, expiresAt }
			])
		}
	]);

	const roles = [...document.querySelectorAll('[aria-label="Roles for Ada Example"] li')];
	expect(roles).toHaveLength(2);
	expect(roles[0].textContent).toContain('Valkey editor');
	expect(roles[0].textContent).not.toContain('Matches filters');
	expect(roles[1].textContent).toContain('Secret viewer');
	expect(roles[1].textContent).toContain('Matches filters');
});

test('keeps multiple facet choices selected while searching roles and resets stale cursors on changes', async () => {
	page.url.search =
		'?after=recipients&roleAfter=options&selectedRoleAfter=selected&role=role-id,app-role-id&roleSearch=secret&recipientType=SERVICE_ACCOUNT';
	await renderPage(true, [], {
		facets: {
			' $fragments': { AccessGrantSubjectFacetCounts: {} },
			recipientTypes: [
				{ value: 'USER', count: 2 },
				{ value: 'SERVICE_ACCOUNT', count: 1 }
			],
			managed: [{ value: false, count: 3 }],
			selectedRoles: {
				edges: [
					{ node: { roleID: 'role-id', name: 'Valkey editor', count: 0 } },
					{ node: { roleID: 'app-role-id', name: 'Application editor', count: 1 } }
				],
				pageInfo: {
					hasNextPage: false,
					hasPreviousPage: false,
					startCursor: null,
					endCursor: null
				},
				' $fragments': { AccessGrantRoleFacetPage: {} }
			},
			roles: {
				edges: [{ node: { roleID: 'secret-role-id', name: 'Secret viewer', count: 4 } }],
				pageInfo: {
					hasNextPage: false,
					hasPreviousPage: true,
					startCursor: 'options-start',
					endCursor: 'options-end'
				},
				' $fragments': { AccessGrantRoleFacetPage: {} }
			}
		}
	});

	const choice = (label: string) =>
		[...document.querySelectorAll<HTMLLabelElement>('label')].find(
			(item) => item.textContent?.replace(/\s+/g, ' ').trim() === label
		)?.control as HTMLInputElement;
	expect(document.body.textContent).toContain('No role assignments match these filters.');
	expect(choice('Valkey editor 0').checked).toBe(true);
	expect(choice('Application editor 1').checked).toBe(true);
	expect(choice('Secret viewer 4').checked).toBe(false);
	expect(choice('Manually assigned 3').checked).toBe(false);
	expect(choice('Service accounts 1').checked).toBe(true);
	choice('Users 2').click();
	expect(goto).toHaveBeenCalledOnce();
	const params = new URLSearchParams(vi.mocked(goto).mock.calls[0][0].toString().slice(1));
	expect(Object.fromEntries(params)).toEqual({
		role: 'role-id,app-role-id',
		roleSearch: 'secret',
		recipientType: 'SERVICE_ACCOUNT,USER'
	});

	await tick();
	const roleSearch = [...document.querySelectorAll('label')].find(
		(label) => label.textContent?.trim() === 'Search roles'
	)?.control as HTMLInputElement;
	roleSearch.value = 'editor';
	roleSearch.dispatchEvent(new Event('input', { bubbles: true }));
	roleSearch.form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
	const roleParams = new URLSearchParams(vi.mocked(goto).mock.calls[1][0].toString().slice(1));
	expect(Object.fromEntries(roleParams)).toEqual({
		after: 'recipients',
		selectedRoleAfter: 'selected',
		role: 'role-id,app-role-id',
		roleSearch: 'editor',
		recipientType: 'SERVICE_ACCOUNT'
	});

	await tick();
	choice('Secret viewer 4').click();
	const added = new URLSearchParams(vi.mocked(goto).mock.calls[2][0].toString().slice(1));
	expect(added.get('role')).toBe('role-id,app-role-id,secret-role-id');

	await tick();
	choice('Valkey editor 0').click();
	const removed = new URLSearchParams(vi.mocked(goto).mock.calls[3][0].toString().slice(1));
	expect(removed.get('role')).toBe('app-role-id');
});

test('summarizes mixed assignment terms without labeling how roles were assigned', async () => {
	const condition = 'resource.environment == "dev"';
	const expiresAt = new Date('2027-01-01T10:00:00Z');
	await renderPage(true, [
		{
			...members,
			grants: grantPage([
				grant,
				{ ...grant, id: 'conditional', condition },
				{
					...grant,
					id: 'expiring',
					expiresAt,
					managed: true
				},
				{
					...grant,
					id: 'membership-assignment',
					managed: true
				},
				{ ...grant, id: 'secret-grant', roleID: 'secret-role-id' }
			])
		}
	]);

	const list = document.querySelector('[aria-label="Roles for Regular team members"]')!;
	expect(list.querySelectorAll('li')).toHaveLength(2);
	expect(list.querySelectorAll('a')).toHaveLength(0);
	expect(list.textContent).toContain('Valkey editor');
	expect(list.textContent).toContain('Secret viewer');
	expect(list.querySelector('.role-restrictions:not(.sr-only)')?.textContent?.trim()).toBe(
		'(Some assignments: Conditional, Expires)'
	);
	const row = list.closest('.subject-list > li')!;
	expect(row.textContent).not.toMatch(
		/Assignment sources|From team membership|Manually assigned|System-managed/
	);
	expect(list.textContent).not.toContain(condition);
	expect(list.querySelector('time')).toBeNull();
});

test('labels audience grants even though they have no individual recipient', async () => {
	const audiences = [
		['TEAM_OWNERS', 'Team owners', 'All owners of this team'],
		['TEAM_MEMBERS', 'Regular team members', 'Members of this team, excluding owners and viewers'],
		['ALL_USERS', 'All signed-in users', undefined]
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

	const headings = [...document.querySelectorAll('h3')];
	expect(headings.map((heading) => heading.textContent?.trim())).toEqual(
		audiences.map(([, label]) => label)
	);
	const descriptions = headings.map((heading) => heading.nextElementSibling?.textContent?.trim());
	expect(descriptions).toEqual(audiences.map(([, , description]) => description));
	expect(document.body.textContent).not.toContain('Assignment target unavailable');
	const links = [...document.querySelectorAll('a')].filter((link) =>
		link.textContent?.includes('Edit assignments')
	);
	expect(links.map((link) => [link.getAttribute('href'), link.getAttribute('aria-label')])).toEqual(
		audiences.map(([audience, label]) => [
			`/team/example/settings/access_roles/recipients/${audience}/edit`,
			`Edit assignments for ${label}`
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

test('shows every loaded role without expanding the recipient', async () => {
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
	expect(roles.querySelectorAll('li')).toHaveLength(Object.keys(roleDetails).length);
	expect(roles.textContent).toContain('Application editor');
	expect(button('Show more roles')).toBeUndefined();
	expect(button('Load more roles')).toBeUndefined();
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
	expect(heading?.textContent?.trim()).toBe('Role assignments');
	expect(heading?.parentElement?.textContent).toContain('0');
	const links = new Map(
		[...document.querySelectorAll('header a')].map((link) => [
			link.textContent?.trim(),
			link.getAttribute('href')
		])
	);
	expect(links.get('Assign role')).toBe('/team/example/settings/access_roles/assign');
	expect(links.get('Custom roles')).toBe('/team/example/settings/access_roles/custom_roles');
	expect(document.body.textContent).toContain('No roles are currently assigned on this team.');
});
