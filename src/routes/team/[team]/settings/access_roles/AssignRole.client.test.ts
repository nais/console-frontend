import { EditorView } from '@codemirror/view';
import { flushSync, mount, tick, unmount } from 'svelte';
import { writable } from 'svelte/store';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
	TeamAccessPermissionsStore,
	TeamAccessRolesStore,
	TeamAccessUsersStore,
	TeamAccessTeamServiceAccountsStore,
	type TeamAccessPermissions$result,
	type TeamAccessRoles$result,
	type TeamAccessUsers$result,
	type TeamAccessTeamServiceAccounts$result
} from '$houdini';
import AssignRole from './AssignRole.svelte';
import { newRoleAssignment, type AssignmentResult } from './assignment';
import { AccessGrantScope } from '$houdini/graphql/enums';

const mocks = vi.hoisted(() => ({
	accounts: vi.fn(),
	moreAccounts: vi.fn(),
	teams: vi.fn(),
	users: vi.fn(),
	moreUsers: vi.fn(),
	moreRoles: vi.fn(),
	grants: vi.fn(),
	audienceGrants: vi.fn()
}));
vi.mock('$app/forms', () => ({ enhance: () => ({ destroy() {} }) }));
vi.mock('$houdini', () => ({
	TeamAccessPermissionsStore: class {},
	TeamAccessRolesStore: class {
		loadNextPage = mocks.moreRoles;
	},
	TeamAccessUsersStore: class {
		fetch = mocks.users;
		loadNextPage = mocks.moreUsers;
	},
	TeamAccessTeamServiceAccountsStore: class {
		fetch = mocks.accounts;
		loadNextPage = mocks.moreAccounts;
	},
	TeamAccessServiceAccountsStore: class {
		fetch = mocks.accounts;
		loadNextPage = mocks.moreAccounts;
	},
	TeamSwitcherSearchStore: class {
		fetch = mocks.teams;
	},
	RecipientAccessGrantsStore: class {
		fetch = mocks.grants;
	},
	AudienceAccessGrantsStore: class {
		fetch = mocks.audienceGrants;
	}
}));

let component: ReturnType<typeof AssignRole> | undefined;
const pageInfo = {
	hasNextPage: true,
	endCursor: 'next',
	hasPreviousPage: false,
	startCursor: null
};
const users: TeamAccessUsers$result = {
	users: {
		edges: [
			{
				cursor: 'user-id',
				node: { id: 'user-id', name: 'Example User', email: 'user@example.com' }
			},
			{
				cursor: 'other-user',
				node: { id: 'other-user', name: 'Other Person', email: 'person@example.com' }
			}
		],
		pageInfo
	}
};
const accounts: TeamAccessTeamServiceAccounts$result = {
	team: {
		serviceAccounts: {
			edges: [
				{
					cursor: 'account-id',
					node: { id: 'account-id', name: 'Team automation', team: { slug: 'example' } }
				}
			],
			pageInfo
		}
	}
};
function userResults(
	nodes: TeamAccessUsers$result['users']['edges'][number]['node'][],
	hasNextPage = false
) {
	return {
		data: {
			users: {
				edges: nodes.map((node) => ({ cursor: node.id, node })),
				pageInfo: { ...pageInfo, hasNextPage }
			}
		},
		errors: null
	};
}
const roleNodes: TeamAccessRoles$result['accessRoles']['edges'][number]['node'][] = [
	{
		id: 'role-id',
		name: 'Valkey writer',
		description: 'Create Valkey instances.',
		permissions: ['valkeys.create'],
		category: 'RESOURCE_ACCESS',
		manualGrantAllowed: true,
		grantScopes: [AccessGrantScope.TEAM]
	},
	{
		id: 'admin-role',
		name: 'Grant administrator',
		description: 'Manage grants.',
		permissions: ['iam.bindings.manage'],
		category: 'ADMINISTRATION',
		manualGrantAllowed: true,
		grantScopes: [AccessGrantScope.TEAM]
	}
];
const additionalRole = {
	...roleNodes[0],
	id: 'second-role',
	name: 'Application editor',
	permissions: ['applications.update']
};
function grantResult(recipientID = 'user-id', revision = 'revision-1', next: string | null = null) {
	return {
		data: {
			node: {
				__typename: 'User',
				id: recipientID,
				accessGrants: {
					revision,
					edges: [],
					pageInfo: { hasNextPage: next !== null, endCursor: next }
				}
			}
		},
		errors: null
	};
}

beforeEach(() => {
	vi.clearAllMocks();
	mocks.accounts.mockResolvedValue({ data: accounts, errors: null });
	mocks.grants.mockImplementation(async ({ variables }) => grantResult(variables.recipientID));
});
afterEach(async () => {
	if (component) await unmount(component);
	component = undefined;
	vi.useRealTimers();
	document.body.replaceChildren();
});

async function renderForm(
	allowed = true,
	preview = false,
	formData?: AssignmentResult,
	nodes = roleNodes,
	hasMoreRoles = false,
	tenant = false
) {
	const team = tenant ? undefined : 'example';
	const permissions: TeamAccessPermissions$result = {
		me: { __typename: 'User', id: 'caller-id' },
		viewerAccess: [
			{ permission: 'iam.bindings.read', allowed: true, decision: 'ALLOWED', preview },
			{
				permission: 'iam.bindings.manage',
				allowed,
				decision: allowed ? 'ALLOWED' : 'DENIED',
				preview
			},
			{ permission: 'iam.bindings.manage_admins', allowed: false, decision: 'DENIED', preview }
		]
	};
	const access = writable({
		data: permissions,
		variables: team ? { team } : {},
		fetching: false,
		errors: null
	});
	const roles: TeamAccessRoles$result = {
		accessRoles: {
			edges: nodes.map((node) => ({ cursor: node.id, node })),
			pageInfo: { ...pageInfo, hasNextPage: hasMoreRoles }
		},
		team: { environments: [{ environment: { name: 'dev' } }, { environment: { name: 'prod' } }] }
	};
	const userState = writable({ data: users, errors: null, fetching: false });
	const roleState = writable({
		data: roles,
		variables: { team: 'example' },
		fetching: false,
		errors: null
	});
	component = mount(AssignRole, {
		target: document.body,
		props: {
			team,
			callerID: 'caller-id',
			TeamAccessPermissions: Object.assign(new TeamAccessPermissionsStore(), access),
			TeamAccessRoles: Object.assign(new TeamAccessRolesStore(), roleState),
			TeamAccessUsers: Object.assign(new TeamAccessUsersStore(), userState),
			TeamAccessTeamServiceAccounts: Object.assign(
				new TeamAccessTeamServiceAccountsStore(),
				writable({
					data: accounts,
					variables: { team: 'example' },
					fetching: false,
					errors: null
				})
			),
			formData
		}
	});
	flushSync();
	await tick();
	return { access, roles: roleState };
}
function field(label: string, scope: ParentNode = document) {
	const element = [...scope.querySelectorAll('label')].find(
		(item) => item.textContent?.trim() === label
	)!;
	return document.getElementById(element.htmlFor) as
		HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
}
async function input(label: string, value: string, scope?: ParentNode) {
	const element = field(label, scope);
	element.value = value;
	element.dispatchEvent(
		new Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })
	);
	flushSync();
	await tick();
	flushSync();
}
async function replaceCondition(scope: ParentNode, value: string) {
	const view = EditorView.findFromDOM(scope.querySelector<HTMLElement>('.cm-editor')!)!;
	view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
	await tick();
}

async function click(label: string, scope: ParentNode = document) {
	[...scope.querySelectorAll('button')]
		.find((button) => button.textContent?.trim() === label)!
		.click();
	flushSync();
	await tick();
	flushSync();
}
function submitButton() {
	return document.querySelector<HTMLButtonElement>('button[type="submit"]')!;
}
function form() {
	return document.querySelector('form')!;
}
function matches(kind = 'users') {
	return [...document.querySelectorAll(`[aria-label="Matching ${kind}"] [role="option"]`)].map(
		(option) => option.getAttribute('aria-label')
	);
}
function optionByName(label: string, scope: ParentNode = document) {
	return [...scope.querySelectorAll('[role="option"]')].find(
		(item) => item.getAttribute('aria-label') === label
	);
}
async function selectMatch(label: string, scope?: ParentNode) {
	const option = optionByName(label, scope)!;
	for (const type of ['pointerdown', 'pointerup']) {
		option.dispatchEvent(
			new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'mouse' })
		);
	}
	await tick();
}
async function chooseUser() {
	await input('User name or email', 'user@example.com');
	await addRole('Valkey writer');
}
function dialog() {
	return document.querySelector<HTMLElement>('[role="dialog"][data-state="open"]')!;
}
async function openRolePicker() {
	const picker = field('Choose a role', dialog());
	picker.focus();
	await tick();
	return picker;
}
async function addRole(label: string) {
	await click('Add role', form());
	await openRolePicker();
	await selectMatch(label, dialog());
	await click('Add to draft', dialog());
}
async function roleAction(name: string) {
	form().querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!.click();
	await tick();
}
function row(name: string) {
	return [...form().querySelectorAll('tbody tr')].find(
		(item) => item.querySelector('th')?.textContent?.trim() === name
	)!;
}

test('offers All tenant users first and loads that group’s grant revision', async () => {
	mocks.audienceGrants.mockResolvedValue({
		data: { accessGrants: grantResult('', 'tenant-revision').data.node.accessGrants },
		errors: null
	});
	await renderForm(true, false, undefined, roleNodes, false, true);
	const picker = field('Assign to') as HTMLSelectElement;
	expect(picker.options[0].text).toBe('All tenant users');

	await input('Assign to', 'tenant-users');

	expect(mocks.audienceGrants).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({ variables: { audience: 'TENANT_USERS' } })
	);
	expect(mocks.grants).not.toHaveBeenCalled();
	await vi.waitFor(() => {
		const values = new FormData(form());
		expect(values.get('recipientID')).toBe('TENANT_USERS');
		expect(values.get('expectedRevision')).toBe('tenant-revision');
	});
	expect(document.body.textContent).toContain(
		'excluding users synced from the nais.io organization'
	);
});

test('waits for all grant pages before enabling assignment or posting a revision', async () => {
	const pending = Promise.withResolvers<ReturnType<typeof grantResult>>();
	const first = grantResult('user-id', 'revision-1', 'next');
	mocks.grants.mockResolvedValueOnce(first).mockReturnValueOnce(pending.promise);
	await renderForm();
	await chooseUser();
	expect(submitButton().disabled).toBe(true);
	expect(document.body.textContent).toContain('Checking existing assignments');
	expect(new FormData(form()).get('expectedRevision')).toBe('');
	pending.resolve(grantResult());
	await tick();
	await tick();
	flushSync();
	expect(submitButton().disabled).toBe(false);
	expect(new FormData(form()).get('expectedRevision')).toBe('revision-1');
});

test('a late grant response cannot restore the previous recipient revision', async () => {
	const pending = Promise.withResolvers<ReturnType<typeof grantResult>>();
	mocks.grants
		.mockReturnValueOnce(pending.promise)
		.mockResolvedValueOnce(grantResult('other-user', 'current-revision'));
	await renderForm();
	await input('User name or email', 'user@example.com');
	await click('Change selection');
	await input('User name or email', 'person@example.com');
	await tick();
	flushSync();
	pending.resolve(grantResult('user-id', 'obsolete-revision'));
	await tick();
	await tick();
	flushSync();
	expect(new FormData(form()).get('recipientID')).toBe('other-user');
	expect(new FormData(form()).get('expectedRevision')).toBe('current-revision');
	expect(submitButton().disabled).toBe(true);
});

test('a grant read error blocks saving until an explicit successful reload', async () => {
	mocks.grants.mockRejectedValueOnce(new Error('Grant read denied'));
	await renderForm();
	await chooseUser();
	expect(submitButton().disabled).toBe(true);
	expect(document.body.textContent).toContain('Grant read denied');
	expect(new FormData(form()).get('expectedRevision')).toBe('');
	await click('Reload assignments');
	await tick();
	flushSync();
	expect(new FormData(form()).get('expectedRevision')).toBe('revision-1');
	expect(submitButton().disabled).toBe(false);
});

test('groups roles and previews a permission search result without selecting it', async () => {
	await renderForm(true, false, undefined, [
		...roleNodes,
		{
			...roleNodes[0],
			id: 'future-role',
			name: 'Metrics reader',
			description: 'Read metrics.',
			permissions: ['metrics.read'],
			category: 'Observability'
		}
	]);
	expect(form().textContent).not.toContain('Add role');
	await input('User name or email', 'user@example.com');
	await click('Add role', form());
	await openRolePicker();
	const groups = [...dialog().querySelectorAll('[role="group"][aria-labelledby]')].map((group) =>
		document.getElementById(group.getAttribute('aria-labelledby')!)?.textContent?.trim()
	);
	expect(groups).toEqual(['Resource access', 'Administration', 'Observability']);

	await input('Choose a role', 'metrics.read', dialog());
	const option = optionByName('Metrics reader', dialog())!;
	expect(dialog().querySelectorAll('[role="option"]')).toHaveLength(1);
	option.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
	await tick();
	expect(dialog().querySelector('.picker-preview')?.textContent).toContain('Read metrics.');
	expect(document.getElementById(option.getAttribute('aria-describedby')!)?.textContent).toBe(
		'Read metrics.'
	);
	expect(dialog().querySelector('[name="assignment.0.conditionMode"]')).toBeNull();
	expect(new FormData(form()).get('roleID')).toBeNull();
	await selectMatch('Metrics reader', dialog());
	await input('Choose a role', 'Valkey', dialog());
	const picker = field('Choose a role', dialog());
	picker.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
	await vi.waitFor(() => {
		expect(picker.getAttribute('aria-expanded')).toBe('false');
		expect(picker.value).toBe('Metrics reader');
	});
	await click('Add to draft', dialog());
	expect(new FormData(form()).get('roleID')).toBe('future-role');
	expect(submitButton().disabled).toBe(false);
});

test('adds a role from a later catalogue page without leaving the draft', async () => {
	const { roles } = await renderForm(true, false, undefined, roleNodes, true);
	mocks.moreRoles.mockImplementationOnce(async () => {
		roles.update((value) => ({
			...value,
			data: {
				...value.data,
				accessRoles: {
					edges: [...roleNodes, additionalRole].map((node) => ({ cursor: node.id, node })),
					pageInfo: { ...pageInfo, hasNextPage: false }
				}
			}
		}));
	});
	await chooseUser();
	await click('Add role', form());
	const picker = await openRolePicker();
	expect(optionByName('Valkey writer', dialog())).toBeUndefined();
	expect(optionByName('Application editor', dialog())).toBeUndefined();
	picker.blur();
	await tick();
	await click('Load more available roles', dialog());
	await openRolePicker();
	await selectMatch('Application editor', dialog());
	await click('Add to draft', dialog());
	expect(new FormData(form()).getAll('roleID')).toEqual(['role-id', 'second-role']);
});

test.each([
	{ manualGrantAllowed: false, grantScopes: [AccessGrantScope.TEAM] },
	{ manualGrantAllowed: true, grantScopes: [AccessGrantScope.TENANT] }
])('removes ineligible roles and invalidates their selection: %j', async (metadata) => {
	const { roles } = await renderForm();
	await chooseUser();
	expect(submitButton().disabled).toBe(false);
	roles.update((value) => ({
		...value,
		data: {
			...value.data,
			accessRoles: {
				...value.data.accessRoles,
				edges: value.data.accessRoles.edges.map(({ cursor, node }) => ({
					cursor,
					node: node.id === 'role-id' ? { ...node, ...metadata } : node
				}))
			}
		}
	}));
	flushSync();
	await tick();
	expect(document.body.textContent).not.toContain('Valkey writer');
	expect(new FormData(form()).get('roleID')).toBeNull();
	expect(submitButton().disabled).toBe(true);
	expect(document.body.textContent).toContain('A selected role is no longer available.');
	await roleAction('Remove Unavailable role');
	expect(document.body.textContent).not.toContain('A selected role is no longer available.');
});

test('searches names and partial emails on the server and clears a selection after editing', async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	const remoteUser = { id: 'remote', name: 'Remote Person', email: 'remote@somewhere.test' };
	mocks.users
		.mockResolvedValueOnce(userResults([remoteUser]))
		.mockResolvedValueOnce(userResults([remoteUser]))
		.mockResolvedValueOnce(userResults([]));
	await renderForm();
	await input('User name or email', 'rem');
	await input('User name or email', '  remOTE pe  ');
	await vi.advanceTimersByTimeAsync(200);
	expect(mocks.users).toHaveBeenCalledExactlyOnceWith({
		policy: 'NetworkOnly',
		variables: { filter: { search: 'remOTE pe' } }
	});
	expect(matches()).toEqual(['Remote Person · remote@somewhere.test']);
	await input('User name or email', '@somewhere');
	await vi.advanceTimersByTimeAsync(200);
	expect(mocks.users).toHaveBeenLastCalledWith({
		policy: 'NetworkOnly',
		variables: { filter: { search: '@somewhere' } }
	});
	await selectMatch('Remote Person · remote@somewhere.test');
	await addRole('Valkey writer');
	expect(new FormData(form()).get('recipientID')).toBe(remoteUser.id);
	expect(submitButton().disabled).toBe(false);
	await click('Change selection');
	expect(form().textContent).toContain('Changing who roles are assigned to will clear');
	await click('Keep selection');
	expect(submitButton().disabled).toBe(false);
	await click('Change selection');
	await click('Change selection');
	await input('User name or email', 'unmatched');
	expect(submitButton()).toBeNull();
	await input('User name or email', 'person@example.com');
	expect(submitButton().disabled).toBe(true);
	expect(new FormData(form()).getAll('roleID')).toEqual([]);
	await click('Change selection');
	await input('User name or email', 'unmatched');
	await vi.advanceTimersByTimeAsync(200);
	expect(document.body.textContent).toContain('No matching users.');
});

test('paginates the current user search instead of the original directory page', async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	const later = { id: 'later-user', name: 'Later Example', email: 'later@example.com' };
	const first = { id: 'first-user', name: 'Later Person', email: 'first@example.com' };
	mocks.users.mockResolvedValueOnce(userResults([first], true));
	mocks.moreUsers.mockResolvedValueOnce(userResults([first, later]));
	await renderForm();
	await input('User name or email', 'Later');
	expect(matches()).toEqual([]);
	await vi.advanceTimersByTimeAsync(200);
	const picker = field('User name or email');
	picker.focus();
	picker.dispatchEvent(
		new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
	);
	expect(document.activeElement?.textContent?.trim()).toBe('Load more users');
	await click('Load more users');
	expect(mocks.moreUsers).toHaveBeenCalledOnce();
	expect(document.activeElement).toBe(picker);
	expect(matches()).toEqual([
		'Later Person · first@example.com',
		'Later Example · later@example.com'
	]);
});

test('dismisses the suggestions with Escape and selects a recipient with the keyboard', async () => {
	await renderForm();
	const picker = field('User name or email');
	picker.focus();
	await tick();
	expect(picker.getAttribute('aria-expanded')).toBe('true');
	expect(matches()).toEqual([
		'Example User · user@example.com',
		'Other Person · person@example.com'
	]);

	async function press(key: string) {
		picker.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
		await tick();
	}
	await press('Escape');
	await vi.waitFor(() => expect(picker.getAttribute('aria-expanded')).toBe('false'));
	expect(new FormData(form()).get('recipientID')).toBe('');

	await press('ArrowDown');
	await vi.waitFor(() => expect(picker.getAttribute('aria-activedescendant')).toBeTruthy());
	await press('Enter');
	expect(new FormData(form()).get('recipientID')).toBe('user-id');
	expect(document.activeElement?.textContent?.trim()).toBe('Change selection');
});

test('ignores a stale user result that would select an obsolete email', async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	const stale = Promise.withResolvers<ReturnType<typeof userResults>>();
	mocks.users.mockReturnValueOnce(stale.promise).mockResolvedValueOnce(userResults([]));
	await renderForm();
	await input('User name or email', 'not-loaded@example.com');
	await vi.advanceTimersByTimeAsync(200);
	await input('User name or email', 'something else');
	await vi.advanceTimersByTimeAsync(200);
	stale.resolve(userResults([{ id: 'stale', name: 'Obsolete', email: 'not-loaded@example.com' }]));
	await tick();
	flushSync();
	expect(new FormData(form()).get('recipientID')).toBe('');
	expect(matches()).toEqual([]);
});
test('stages per-role conditions and expiry separately and discards cancelled edits', async () => {
	await renderForm(true, false, undefined, [...roleNodes, additionalRole]);
	await chooseUser();
	await addRole('Application editor');
	await roleAction('Edit Valkey writer');
	const valkey = dialog();
	await input('Where it applies', 'guided', valkey);
	(field('dev', valkey) as HTMLInputElement).click();
	(field('prod', valkey) as HTMLInputElement).click();
	flushSync();
	await tick();
	await click('Add label match', valkey);
	await input('Label key 1', 'app', valkey);
	await input('Label value 1', 'cache', valkey);
	await input('When it expires', 'at', valkey);
	expect(submitButton().disabled).toBe(true);
	await input('Expiry date and time', '2099-01-15T16:30', valkey);
	await click('Apply to draft', valkey);
	await roleAction('Edit Application editor');
	await input('Where it applies', 'guided', dialog());
	await click('Cancel', dialog());
	const values = new FormData(form());
	expect(form().method).toBe('post');
	expect(values.get('recipientID')).toBe('user-id');
	expect(values.getAll('roleID')).toEqual(['role-id', 'second-role']);
	expect(values.get('expectedRevision')).toBe('revision-1');
	expect(values.getAll('assignment.0.environments')).toEqual(['dev', 'prod']);
	expect(values.getAll('assignment.0.labelKey')).toEqual(['app']);
	expect(values.get('assignment.0.localExpiry')).toBe('2099-01-15T16:30');
	expect(values.get('assignment.0.timeZone')).toBeTruthy();
	expect(values.get('assignment.1.conditionMode')).toBe('none');
	expect(values.get('assignment.1.expiryMode')).toBe('never');
	expect(values.has('assignment.1.localExpiry')).toBe(false);
	expect(row('Valkey writer').textContent).toContain('Environments: dev, prod');
	expect(row('Valkey writer').textContent).toContain('app = "cache"');
	expect(row('Valkey writer').querySelector('time')?.dateTime).toMatch(/2099-01-1[56]T/);
	expect(row('Application editor').textContent).toContain('Never');
	expect(row('Application editor').textContent).toContain('All team resources');
	expect(submitButton().disabled).toBe(false);
});

test.each([true, false])('denied access disables the POST form in preview=%s', async (preview) => {
	await renderForm(false, preview);
	await input('User name or email', 'user@example.com');
	expect(submitButton().disabled).toBe(true);
});

test('denied roles cannot be added, and pending permissions invalidate approval', async () => {
	const { access } = await renderForm();
	await input('User name or email', 'user@example.com');
	await click('Add role', form());
	await openRolePicker();
	expect(
		optionByName('Grant administrator (permission required)', dialog())?.getAttribute(
			'aria-disabled'
		)
	).toBe('true');
	await selectMatch('Grant administrator (permission required)', dialog());
	expect(dialog().querySelector('[name="assignment.0.conditionMode"]')).toBeNull();
	await selectMatch('Valkey writer', dialog());
	await click('Add to draft', dialog());
	access.update((value) => ({ ...value, fetching: true }));
	flushSync();
	expect(submitButton().disabled).toBe(true);
});

test('keeps form indices aligned after removal and cannot submit an empty draft', async () => {
	await renderForm(true, false, undefined, [...roleNodes, additionalRole]);
	await chooseUser();
	await addRole('Application editor');
	await roleAction('Edit Application editor');
	const application = dialog();
	await input('Where it applies', 'advanced', application);
	const editor = application.querySelector('[role="textbox"][contenteditable="true"]')!;
	const labelID = editor.getAttribute('aria-labelledby')!;
	expect(document.getElementById(labelID)?.textContent?.trim()).toBe('CEL condition');
	expect(editor.getAttribute('aria-invalid')).toBe('true');
	await replaceCondition(application, 'resource.name == "app"');
	expect(editor.querySelector('.hljs-string')?.textContent).toBe('"app"');
	expect(editor.getAttribute('aria-invalid')).toBe('false');
	const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
	editor.dispatchEvent(tab);
	expect(tab.defaultPrevented).toBe(false);
	await click('Apply to draft', application);
	await roleAction('Remove Valkey writer');
	expect(new FormData(form()).getAll('roleID')).toEqual(['second-role']);
	expect(new FormData(form()).get('assignment.0.advancedCondition')).toBe('resource.name == "app"');
	expect(submitButton().disabled).toBe(false);
	await roleAction('Remove Application editor');
	expect(new FormData(form()).getAll('roleID')).toEqual([]);
	expect(submitButton().disabled).toBe(true);
});

test('browses from a team to its service accounts and searches account names', async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	await renderForm();
	mocks.teams.mockResolvedValueOnce({
		data: {
			search: {
				nodes: [{ __typename: 'Team', slug: 'other-team' }],
				pageInfo: { hasNextPage: false, endCursor: null }
			}
		},
		errors: null
	});
	const remoteAccounts = {
		data: {
			team: {
				serviceAccounts: {
					edges: [
						{
							cursor: 'other-account',
							node: { id: 'other-account', name: 'Deploy bot', team: { slug: 'other-team' } }
						}
					],
					pageInfo
				}
			}
		},
		errors: null
	};
	mocks.accounts
		.mockResolvedValueOnce({ data: accounts, errors: null })
		.mockResolvedValueOnce(remoteAccounts)
		.mockResolvedValueOnce(remoteAccounts);
	await input('Assign to', 'service-account');
	await input('Service account name', 'AUTOMATION');
	await vi.advanceTimersByTimeAsync(200);
	expect(mocks.accounts).toHaveBeenLastCalledWith({
		policy: 'NetworkOnly',
		variables: { team: 'example', filter: { search: 'AUTOMATION' } }
	});
	expect(matches('service accounts')).toEqual(['Team automation (example)']);
	await input('Service account team', 'other');
	expect(submitButton()).toBeNull();
	await vi.advanceTimersByTimeAsync(200);
	flushSync();
	expect(matches('teams')).toContain('other-team');
	expect(mocks.accounts).not.toHaveBeenCalledWith(
		expect.objectContaining({
			variables: { team: 'other-team' }
		})
	);
	await selectMatch('other-team');
	expect(mocks.accounts).toHaveBeenCalledWith({
		policy: 'NetworkOnly',
		variables: { team: 'other-team' }
	});
	await input('Service account name', 'deploy');
	await vi.advanceTimersByTimeAsync(200);
	expect(mocks.accounts).toHaveBeenLastCalledWith({
		policy: 'NetworkOnly',
		variables: { team: 'other-team', filter: { search: 'deploy' } }
	});
	expect(matches('service accounts')).toEqual(['Deploy bot (other-team)']);
	await selectMatch('Deploy bot (other-team)');
	await addRole('Valkey writer');
	expect(submitButton().disabled).toBe(false);
	expect(new FormData(form()).get('recipientID')).toBe('other-account');
});

test('finds a team on a later search page even when it has no service accounts', async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	await renderForm();
	mocks.teams
		.mockResolvedValueOnce({
			data: {
				search: {
					nodes: [{ __typename: 'Team', slug: 'project-one' }],
					pageInfo: { hasNextPage: true, endCursor: 'next-team' }
				}
			},
			errors: null
		})
		.mockResolvedValueOnce({
			data: {
				search: {
					nodes: [{ __typename: 'Team', slug: 'project-two' }],
					pageInfo: { hasNextPage: false, endCursor: null }
				}
			},
			errors: null
		});
	mocks.accounts.mockResolvedValueOnce({
		data: {
			team: { serviceAccounts: { edges: [], pageInfo: { ...pageInfo, hasNextPage: false } } }
		},
		errors: null
	});
	await input('Assign to', 'service-account');
	await input('Service account team', 'project');
	const accountField = field('Service account name');
	expect(accountField.disabled).toBe(true);
	await vi.advanceTimersByTimeAsync(200);
	await click('Load more teams');
	expect(mocks.teams).toHaveBeenLastCalledWith({
		variables: { query: 'project', after: 'next-team' },
		policy: 'NetworkOnly'
	});
	expect(matches('teams')).toEqual(['project-one', 'project-two']);
	await selectMatch('project-two');

	expect(mocks.accounts).toHaveBeenCalledExactlyOnceWith({
		variables: { team: 'project-two' },
		policy: 'NetworkOnly'
	});
	expect(field('Service account team').value).toBe('project-two');
	expect(accountField.disabled).toBe(true);
	expect(
		document.getElementById(accountField.getAttribute('aria-describedby')!)?.textContent?.trim()
	).toBe('No service accounts available for this team.');
	expect(new FormData(form()).get('recipientID')).toBe('');
});

test('searches tenant accounts and ignores stale results after switching recipient types', async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	await renderForm();
	const pending = Promise.withResolvers<{
		data: { serviceAccounts: typeof accounts.team.serviceAccounts };
		errors: null;
	}>();
	const tenantAccount = { id: 'tenant-account', name: 'Deploy bot', team: null };
	mocks.accounts
		.mockResolvedValueOnce({ data: { serviceAccounts: { edges: [], pageInfo } }, errors: null })
		.mockResolvedValueOnce({
			data: {
				serviceAccounts: { edges: [{ cursor: tenantAccount.id, node: tenantAccount }], pageInfo }
			},
			errors: null
		})
		.mockResolvedValueOnce({
			data: {
				serviceAccounts: { edges: [{ cursor: tenantAccount.id, node: tenantAccount }], pageInfo }
			},
			errors: null
		})
		.mockReturnValueOnce(pending.promise);
	await input('Assign to', 'service-account');
	field('Service account team').focus();
	await tick();
	await selectMatch('Tenant service accounts');
	await input('Service account name', 'deploy');
	await vi.advanceTimersByTimeAsync(200);
	expect(mocks.accounts).toHaveBeenLastCalledWith({
		policy: 'NetworkOnly',
		variables: { filter: { search: 'deploy' } }
	});
	expect(matches('service accounts')).toEqual(['Deploy bot (tenant)']);
	await selectMatch('Deploy bot (tenant)');
	expect(new FormData(form()).get('recipientID')).toBe('tenant-account');
	await click('Change selection');
	await input('Service account name', 'new search');
	await vi.advanceTimersByTimeAsync(200);
	expect(document.body.textContent).toContain('Searching service accounts...');
	await input('Assign to', 'user');
	pending.resolve({ data: { serviceAccounts: accounts.team.serviceAccounts }, errors: null });
	await tick();
	flushSync();
	expect(new FormData(form()).get('recipientID')).toBe('');
	expect(matches('service accounts')).toEqual([]);
});

test('restores each assignment and the recipient after a server error', async () => {
	await renderForm(true, false, {
		recipientType: 'user',
		recipientID: 'user-id',
		recipient: 'user@example.com',
		serviceAccountTeam: '',
		expectedRevision: 'revision-1',
		assignments: [
			{
				...newRoleAssignment('role-id'),
				conditionMode: 'guided',
				environments: ['dev', 'prod'],
				labels: [{ key: 'app', value: 'cache' }],
				expiryMode: 'at',
				localExpiry: '2099-01-15T16:30',
				timeZone: 'Europe/Oslo'
			},
			newRoleAssignment('admin-role')
		],
		error: 'Assignment denied by API'
	});
	expect(document.body.textContent).toContain('Assignment denied by API');
	expect(form().textContent).toContain('user@example.com');
	expect(new FormData(form()).getAll('roleID')).toEqual(['role-id', 'admin-role']);
	expect(new FormData(form()).getAll('assignment.0.environments')).toEqual(['dev', 'prod']);
	expect(new FormData(form()).get('assignment.0.localExpiry')).toBe('2099-01-15T16:30');
	expect(new FormData(form()).get('assignment.1.expiryMode')).toBe('never');
	await roleAction('Edit Valkey writer');
	const valkey = dialog();
	await input('Where it applies', 'advanced', valkey);
	const editor = valkey.querySelector('[role="textbox"]')!;
	expect(editor.textContent).toContain('resource.environment == "prod"');
	expect(editor.querySelector('.hljs-string')?.textContent).toBe('"dev"');
	await replaceCondition(valkey, 'resource.name == "replacement"');
	expect(editor.querySelector('.hljs-string')?.textContent).toBe('"replacement"');
	await click('Apply to draft', valkey);
	expect(new FormData(form()).get('assignment.0.advancedCondition')).toBe(
		'resource.name == "replacement"'
	);
});

test('an incomplete label never becomes an unrestricted grant', async () => {
	await renderForm();
	await input('User name or email', 'user@example.com');
	await click('Add role', form());
	await openRolePicker();
	await selectMatch('Valkey writer', dialog());
	await input('Where it applies', 'guided', dialog());
	await click('Add label match', dialog());
	expect(
		[...dialog().querySelectorAll('button')].find(
			(button) => button.textContent?.trim() === 'Add to draft'
		)?.disabled
	).toBe(true);
	expect(dialog().textContent).toContain('Every label match needs a key.');
	expect(new FormData(form()).get('roleID')).toBeNull();
});
