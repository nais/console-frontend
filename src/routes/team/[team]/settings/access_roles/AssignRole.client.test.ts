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
	grants: vi.fn()
}));
vi.mock('$app/forms', () => ({ enhance: () => ({ destroy() {} }) }));
vi.mock('$houdini', () => ({
	TeamAccessPermissionsStore: class {},
	TeamAccessRolesStore: class {
		loadNextPage = vi.fn();
	},
	TeamAccessUsersStore: class {
		loadNextPage = mocks.users;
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
		nodes: [
			{ id: 'user-id', name: 'Example User', email: 'user@example.com' },
			{ id: 'other-user', name: 'Other Person', email: 'person@example.com' }
		],
		pageInfo
	}
};
const accounts: TeamAccessTeamServiceAccounts$result = {
	team: {
		serviceAccounts: {
			nodes: [{ id: 'account-id', name: 'Team automation', team: { slug: 'example' } }],
			pageInfo
		}
	}
};
const roleNodes: TeamAccessRoles$result['accessRoles']['nodes'] = [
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
					nodes: [],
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
	nodes = roleNodes
) {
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
		variables: { team: 'example' },
		fetching: false,
		errors: null
	});
	const roles: TeamAccessRoles$result = {
		accessRoles: {
			nodes,
			pageInfo: { ...pageInfo, hasNextPage: false }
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
	mocks.users.mockImplementation(async () => {
		const result = {
			data: {
				users: {
					nodes: [
						...users.users.nodes,
						{ id: 'later-user', name: 'Later Example', email: 'later@example.com' }
					],
					pageInfo: { ...pageInfo, hasNextPage: false }
				}
			},
			errors: null,
			fetching: false
		};
		userState.set(result);
		return result;
	});
	component = mount(AssignRole, {
		target: document.body,
		props: {
			team: 'example',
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
function suggestions(label: string) {
	return [
		...document.getElementById(field(label).getAttribute('list')!)!.querySelectorAll('option')
	].map((option) => ({ value: option.value, label: option.textContent }));
}
async function chooseUser() {
	await input('User name or email', 'user@example.com');
	await chooseRole('Valkey writer');
}
async function chooseRole(name: string) {
	(field(name) as HTMLInputElement).click();
	flushSync();
	await tick();
	flushSync();
}
function assignment(name: string) {
	return [...document.querySelectorAll('section')].find((section) => {
		const headingID = section.getAttribute('aria-labelledby');
		return headingID && document.getElementById(headingID)?.textContent === name;
	})!;
}

test('waits for all grant pages before enabling assignment or posting a revision', async () => {
	const pending = Promise.withResolvers<ReturnType<typeof grantResult>>();
	const first = grantResult('user-id', 'revision-1', 'next');
	mocks.grants.mockResolvedValueOnce(first).mockReturnValueOnce(pending.promise);
	await renderForm();
	await chooseUser();
	expect(submitButton().disabled).toBe(true);
	expect(document.body.textContent).toContain('Loading all current grants...');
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
	await chooseUser();
	await input('User name or email', 'person@example.com');
	await tick();
	flushSync();
	pending.resolve(grantResult('user-id', 'obsolete-revision'));
	await tick();
	await tick();
	flushSync();
	expect(new FormData(form()).get('recipientID')).toBe('other-user');
	expect(new FormData(form()).get('expectedRevision')).toBe('current-revision');
	expect(submitButton().disabled).toBe(false);
});

test('a grant read error blocks saving until an explicit successful reload', async () => {
	mocks.grants.mockRejectedValueOnce(new Error('Grant read denied'));
	await renderForm();
	await chooseUser();
	expect(submitButton().disabled).toBe(true);
	expect(document.body.textContent).toContain('Grant read denied');
	expect(new FormData(form()).get('expectedRevision')).toBe('');
	await click('Reload current grants');
	await tick();
	flushSync();
	expect(new FormData(form()).get('expectedRevision')).toBe('revision-1');
	expect(submitButton().disabled).toBe(false);
});

test('groups roles using server categories and shows descriptions before selection', async () => {
	await renderForm(true, false, undefined, [
		...roleNodes,
		{
			...roleNodes[0],
			id: 'future-role',
			name: 'Metrics reader',
			description: 'Read metrics.',
			category: 'Observability'
		}
	]);
	const headings = [...document.querySelectorAll('h3')].map((heading) => heading.textContent);
	expect(headings).toEqual(['Resource access', 'Administration', 'Observability']);
	expect(document.body.textContent).toContain('Create Valkey instances.');
	expect(document.body.textContent).toContain('Manage grants.');
	expect(document.body.textContent).toContain('Read metrics.');
	expect(new FormData(form()).get('roleID')).toBeNull();
	await input('User name or email', 'user@example.com');
	await chooseRole('Metrics reader');
	expect(new FormData(form()).get('roleID')).toBe('future-role');
	expect(submitButton().disabled).toBe(false);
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
				nodes: value.data.accessRoles.nodes.map((role) =>
					role.id === 'role-id' ? { ...role, ...metadata } : role
				)
			}
		}
	}));
	flushSync();
	await tick();
	expect(document.body.textContent).not.toContain('Valkey writer');
	expect(new FormData(form()).get('roleID')).toBeNull();
	expect(submitButton().disabled).toBe(true);
	expect(document.body.textContent).toContain('A selected role is no longer available.');
	await click('Clear selected roles');
	expect(document.body.textContent).not.toContain('A selected role is no longer available.');
});

test('partially matches user names and emails and clears a previous selection after editing', async () => {
	await renderForm();
	expect(document.body.textContent).not.toContain('loaded users by name or email');
	await input('User name or email', 'examPLE us');
	expect(suggestions('User name or email')).toEqual([
		{ value: 'user@example.com', label: 'Example User - user@example.com' }
	]);
	await input('User name or email', 'person@');
	expect(suggestions('User name or email').map((option) => option.value)).toEqual([
		'person@example.com'
	]);
	await chooseUser();
	expect(submitButton().disabled).toBe(false);
	await input('User name or email', 'unmatched');
	expect(submitButton().disabled).toBe(true);
	expect(document.body.textContent).toContain('No matching loaded users.');
});

test('widens best-effort user search with explicit pagination', async () => {
	await renderForm();
	await input('User name or email', 'Later');
	expect(suggestions('User name or email')).toEqual([]);
	await click('Load more users');
	expect(mocks.users).toHaveBeenCalledOnce();
	expect(suggestions('User name or email').map((option) => option.value)).toEqual([
		'later@example.com'
	]);
});

test('keeps per-role conditions and expiry separate, including after collapsing the editors', async () => {
	await renderForm(true, false, undefined, [...roleNodes, additionalRole]);
	await chooseUser();
	await chooseRole('Application editor');
	const valkey = assignment('Valkey writer');
	const application = assignment('Application editor');
	await click('Configure Valkey writer');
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
	await click('Configure Valkey writer');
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
	expect(valkey.textContent).toContain('Environments: dev, prod');
	expect(valkey.textContent).toContain('app = "cache"');
	expect(valkey.querySelector('time')?.dateTime).toMatch(/2099-01-1[56]T/);
	expect(application.textContent).toContain('Never expires');
	expect(application.textContent).toContain('No restrictions within this team');
	expect(submitButton().disabled).toBe(false);
});

test.each([true, false])('denied access disables the POST form in preview=%s', async (preview) => {
	await renderForm(false, preview);
	await chooseUser();
	expect(submitButton().disabled).toBe(true);
});

test('one denied role blocks the selection, and pending permissions invalidate approval', async () => {
	const { access } = await renderForm();
	await chooseUser();
	await chooseRole('Grant administrator');
	expect(submitButton().disabled).toBe(true);
	await chooseRole('Grant administrator');
	expect(submitButton().disabled).toBe(false);
	access.update((value) => ({ ...value, fetching: true }));
	flushSync();
	expect(submitButton().disabled).toBe(true);
});

test('allows removing one role or clearing all roles, but cannot submit an empty selection', async () => {
	await renderForm(true, false, undefined, [...roleNodes, additionalRole]);
	await chooseUser();
	await chooseRole('Application editor');
	const application = assignment('Application editor');
	await click('Configure Application editor');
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
	expect(submitButton().disabled).toBe(false);
	await chooseRole('Valkey writer');
	expect(new FormData(form()).getAll('roleID')).toEqual(['second-role']);
	expect(new FormData(form()).get('assignment.0.advancedCondition')).toBe('resource.name == "app"');
	expect(submitButton().disabled).toBe(false);
	await click('Clear selected roles');
	expect(new FormData(form()).getAll('roleID')).toEqual([]);
	expect(submitButton().disabled).toBe(true);
});

test('browses from a team to its service accounts and searches account names', async () => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
	await renderForm();
	mocks.teams.mockResolvedValueOnce({
		data: { search: { nodes: [{ __typename: 'Team', slug: 'other-team' }] } },
		errors: null
	});
	mocks.accounts.mockResolvedValueOnce({
		data: {
			team: {
				serviceAccounts: {
					nodes: [{ id: 'other-account', name: 'Deploy bot', team: { slug: 'other-team' } }],
					pageInfo
				}
			}
		},
		errors: null
	});
	await input('Recipient type', 'service-account');
	await input('Service account name', 'AUTOMATION');
	expect(suggestions('Service account name')[0].value).toBe('Team automation (example)');
	await input('Service account team', 'other');
	expect(submitButton().disabled).toBe(true);
	await vi.advanceTimersByTimeAsync(200);
	flushSync();
	expect(suggestions('Service account team').map((option) => option.value)).toContain('other-team');
	await input('Service account team', 'other-team');
	expect(mocks.accounts).toHaveBeenCalledWith({
		policy: 'NetworkOnly',
		variables: { team: 'other-team' }
	});
	await input('Service account name', 'deploy');
	expect(suggestions('Service account name')[0].value).toBe('Deploy bot (other-team)');
	await input('Service account name', 'Deploy bot (other-team)');
	await chooseRole('Valkey writer');
	expect(submitButton().disabled).toBe(false);
	expect(new FormData(form()).get('recipientID')).toBe('other-account');
});

test('retains the all-teams choice and ignores stale account results after switching recipient types', async () => {
	await renderForm();
	const pending = Promise.withResolvers<{
		data: { serviceAccounts: typeof accounts.team.serviceAccounts };
		errors: null;
	}>();
	mocks.accounts.mockReturnValueOnce(pending.promise);
	await input('Recipient type', 'service-account');
	await input('Service account team', 'All teams');
	expect(document.body.textContent).toContain('Loading service accounts...');
	await input('Recipient type', 'user');
	pending.resolve({ data: { serviceAccounts: accounts.team.serviceAccounts }, errors: null });
	await tick();
	flushSync();
	expect(new FormData(form()).get('recipientID')).toBe('');
	expect(document.body.textContent).not.toContain('Selected recipient:');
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
	expect(field('User name or email').value).toBe('user@example.com');
	expect(new FormData(form()).getAll('roleID')).toEqual(['role-id', 'admin-role']);
	expect(new FormData(form()).getAll('assignment.0.environments')).toEqual(['dev', 'prod']);
	expect(new FormData(form()).get('assignment.0.localExpiry')).toBe('2099-01-15T16:30');
	expect(new FormData(form()).get('assignment.1.expiryMode')).toBe('never');
	await click('Configure Valkey writer');
	const valkey = assignment('Valkey writer');
	await input('Where it applies', 'advanced', valkey);
	expect(new FormData(form()).get('assignment.0.advancedCondition')).toContain(
		'resource.environment == "prod"'
	);

	const editor = valkey.querySelector('[role="textbox"]')!;
	expect(editor.querySelector('.hljs-string')?.textContent).toBe('"dev"');
	await replaceCondition(valkey, 'resource.name == "replacement"');
	expect(editor.querySelector('.hljs-string')?.textContent).toBe('"replacement"');
	expect(new FormData(form()).get('assignment.0.advancedCondition')).toBe(
		'resource.name == "replacement"'
	);
});

test('shows unrestricted scope as helper text rather than an alert', async () => {
	await renderForm();
	await chooseRole('Valkey writer');
	const note = [...document.querySelectorAll('p')].find((paragraph) =>
		paragraph.textContent?.includes('No restrictions within this team')
	);
	expect(note).toBeDefined();
	expect(note!.closest('[role="status"], [role="alert"]')).toBeNull();
});

test('an incomplete label never becomes an unrestricted grant', async () => {
	await renderForm();
	await chooseUser();
	await click('Configure Valkey writer');
	await input('Where it applies', 'guided', assignment('Valkey writer'));
	await click('Add label match', assignment('Valkey writer'));
	expect(submitButton().disabled).toBe(true);
	expect(document.body.textContent).toContain('Every label match needs a key.');
});
