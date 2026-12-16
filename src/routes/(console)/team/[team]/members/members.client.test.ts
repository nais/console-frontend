import { DataSource } from 'houdini/runtime/types';
import { setImmediate } from 'node:timers/promises';
import { flushSync, mount, unmount, type ComponentProps } from 'svelte';
import { fromStore, readable, writable } from 'svelte/store';
import MembersPage from './+page.svelte';

const { mutate, lookup, search, fetchMembership, navigating } = vi.hoisted(() => ({
	mutate: vi.fn(),
	lookup: vi.fn(),
	search: vi.fn(),
	fetchMembership: vi.fn(),
	navigating: {
		complete: null as Promise<void> | null,
		to: null as { params: { team: string } } | null
	}
}));
const user = { id: 'user-id', name: 'Example User', email: 'user@example.com' };
const member = { role: 'MEMBER', user };
const otherUser = { id: 'other-id', name: 'Other User', email: 'other@example.com' };
const variables = {
	team: 'example',
	first: 25,
	after: '',
	orderBy: { field: 'NAME', direction: 'ASC' }
};

vi.mock('$app/state', () => ({
	navigating,
	page: { url: new URL('https://console.test/team/example/members') }
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('#lib/domain/activity/TeamActivityCard.svelte', () => ({ default: vi.fn() }));
vi.mock('$houdini', async () => ({
	...(await import('$houdini/graphql/enums')),
	AddMemberMembershipStore: class {
		fetch = fetchMembership;
		subscribe = () => () => {};
	},
	AddMemberSuggestionsStore: class {
		fetch = search;
		subscribe = () => () => {};
	},
	AddMemberUserStore: class {
		fetch = lookup;
		subscribe = () => () => {};
	},
	graphql: (document: string) => {
		if (document.includes('mutation')) return { mutate };
		return {
			...readable({
				data: document.includes('query TeamMember(') ? { team: { member } } : null,
				errors: null
			}),
			fetch: vi.fn()
		};
	}
}));

function snapshot(
	members = [member],
	listVariables = variables,
	page: {
		totalCount?: number;
		hasNextPage?: boolean;
		hasPreviousPage?: boolean;
		endCursor?: string;
	} = {}
) {
	return {
		data: {
			team: {
				slug: listVariables.team,
				members: {
					edges: members.map((node) => ({ node })),
					pageInfo: {
						totalCount: members.length,
						hasNextPage: false,
						hasPreviousPage: false,
						...page
					}
				}
			}
		},
		variables: listVariables,
		errors: null,
		source: DataSource.Network
	};
}

type Snapshot = ReturnType<typeof snapshot>;
type ListResult = Omit<Snapshot, 'data' | 'errors'> & {
	data: Snapshot['data'] | null;
	errors: { message: string }[] | null;
};
const members = writable<ListResult>(snapshot());
const refresh = vi.fn();
const initialRoute = { team: variables.team, store: { ...members, fetch: refresh } };
const route = fromStore(writable(initialRoute));
let component: ReturnType<typeof MembersPage> | undefined;

beforeEach(() => {
	vi.stubGlobal('matchMedia', () => ({
		matches: false,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	}));
	navigating.complete = null;
	navigating.to = null;
	route.current = initialRoute;
	members.set(snapshot());
	refresh.mockResolvedValue(snapshot());
	lookup.mockResolvedValue(exactUser(otherUser));
	component = mount(MembersPage, {
		target: document.body,
		props: {
			get params() {
				return { team: route.current.team };
			},
			get data() {
				return {
					teamSlug: route.current.team,
					viewerIsOwner: true,
					UserInfo: readable({ data: null }),
					Members: route.current.store
				} as unknown as ComponentProps<typeof MembersPage>['data'];
			}
		}
	});
	flushSync();
});

afterEach(async () => {
	if (component) await unmount(component);
	component = undefined;
	vi.useRealTimers();
	vi.resetAllMocks();
	vi.unstubAllGlobals();
});

function navigate(listVariables: typeof variables, visibleMember = member) {
	const result = snapshot([visibleMember], listVariables);
	const store = { ...writable<ListResult>(result), fetch: vi.fn().mockResolvedValue(result) };
	route.current = { team: listVariables.team, store };
	flushSync();
	return store.fetch;
}

function clickButton(label: string, root: ParentNode = document) {
	const button = [...root.querySelectorAll('button')].find(
		(element) => (element.getAttribute('aria-label') ?? element.textContent?.trim()) === label
	);
	expect(button).toBeDefined();
	button!.click();
	flushSync();
	return button!;
}

function dialog() {
	return document.querySelector<HTMLElement>('[role="dialog"][data-state="open"]');
}

function suggestions(users: (typeof user)[]) {
	return { data: { users: { edges: users.map((node) => ({ node })) } } };
}

function exactUser(user: typeof otherUser, source: string | null = 'TENANT') {
	return { source: DataSource.Network, data: { user: { ...user, source } } };
}

function enterEmail(value: string) {
	const input = dialog()!.querySelector('input[type="email"]') as HTMLInputElement;
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	flushSync();
	return input;
}

test('debounces suggestions for meaningful input and selects without another lookup or submit', async () => {
	vi.useFakeTimers();
	search.mockResolvedValue(suggestions([user, otherUser]));
	clickButton('Add member');
	await vi.advanceTimersByTimeAsync(300);
	expect(search).not.toHaveBeenCalled();
	enterEmail('  Ot  ');
	await vi.advanceTimersByTimeAsync(300);
	expect(search).not.toHaveBeenCalled();
	enterEmail('Oth');
	await vi.advanceTimersByTimeAsync(200);
	const input = enterEmail('Other');
	await vi.advanceTimersByTimeAsync(299);
	expect(search).not.toHaveBeenCalled();
	await vi.advanceTimersByTimeAsync(1);
	flushSync();
	expect(search).toHaveBeenCalledExactlyOnceWith({
		policy: 'NoCache',
		variables: { query: 'Other' }
	});
	expect(fetchMembership).not.toHaveBeenCalled();
	expect(dialog()?.textContent).not.toContain(user.email);
	clickButton(`${otherUser.name} (${otherUser.email})`, dialog()!);
	expect(input.value).toBe(otherUser.email);
	await vi.advanceTimersByTimeAsync(300);
	enterEmail('Cancelled');
	clickButton('Cancel', dialog()!);
	await vi.advanceTimersByTimeAsync(300);
	expect(search).toHaveBeenCalledTimes(1);
	expect(lookup).not.toHaveBeenCalled();
	expect(mutate).not.toHaveBeenCalled();
});

test('up and down arrows move focus through suggestions without submitting', async () => {
	vi.useFakeTimers();
	members.set(snapshot([]));
	search.mockResolvedValue(suggestions([user, otherUser]));
	clickButton('Add member');
	const input = enterEmail('example');
	input.focus();
	await vi.advanceTimersByTimeAsync(300);
	const [first, last] = dialog()!.querySelectorAll('ul[aria-label="User suggestions"] button');
	const press = (key: string) =>
		document.activeElement!.dispatchEvent(
			new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
		);

	press('ArrowDown');
	expect(document.activeElement).toBe(first);
	press('ArrowDown');
	expect(document.activeElement).toBe(last);
	press('ArrowUp');
	expect(document.activeElement).toBe(first);

	input.focus();
	press('ArrowUp');
	expect(document.activeElement).toBe(last);
	expect(input.value).toBe('example');
	expect(lookup).not.toHaveBeenCalled();
});

test.each([
	{ knownTotal: 42, first: 42 },
	{ knownTotal: 251, first: 250 }
])(
	'shares the paginated membership lookup for $knownTotal members with first: $first',
	async ({ knownTotal, first }) => {
		vi.useFakeTimers();
		const totalCount = first + 1;
		const cursor = String(first);
		const extraMembers = Array.from({ length: first }, (_, index) => ({
			...member,
			user: { ...user, id: `member-${index}` }
		}));
		const offPageUser = { ...extraMembers[0].user, email: 'off-page@example.com' };
		const firstPage = Promise.withResolvers<Snapshot>();
		members.set(
			snapshot(
				[member],
				{ ...variables, after: '25' },
				{
					totalCount: knownTotal,
					hasPreviousPage: true
				}
			)
		);
		fetchMembership
			.mockReturnValueOnce(firstPage.promise)
			.mockResolvedValueOnce(snapshot([member], variables, { totalCount, hasPreviousPage: true }));
		search.mockResolvedValue(suggestions([offPageUser, otherUser]));

		clickButton('Add member');
		expect(fetchMembership).not.toHaveBeenCalled();
		enterEmail('Other');
		await vi.advanceTimersByTimeAsync(300);
		expect(fetchMembership).toHaveBeenCalledExactlyOnceWith({
			policy: 'NoCache',
			variables: { team: variables.team, first, after: null }
		});

		enterEmail('Example');
		await vi.advanceTimersByTimeAsync(300);
		expect(fetchMembership).toHaveBeenCalledTimes(1);
		firstPage.resolve(
			snapshot(extraMembers, variables, {
				totalCount,
				hasNextPage: true,
				endCursor: cursor
			})
		);
		await vi.advanceTimersByTimeAsync(0);
		expect(fetchMembership).toHaveBeenLastCalledWith({
			policy: 'NoCache',
			variables: { team: variables.team, first, after: cursor }
		});
		expect(dialog()?.textContent).toContain(otherUser.email);
		expect(dialog()?.textContent).not.toContain(offPageUser.email);

		enterEmail('User');
		await vi.advanceTimersByTimeAsync(300);
		expect(dialog()?.textContent).toContain('1 suggestion.');
		expect(fetchMembership).toHaveBeenCalledTimes(2);
	}
);

test.each(['failed', 'incomplete'])(
	'shows unfiltered suggestions when membership retrieval is %s',
	async (outcome) => {
		vi.useFakeTimers();
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			members.set(snapshot([member], variables, { totalCount: 42, hasNextPage: true }));
			if (outcome === 'failed') fetchMembership.mockRejectedValue(new Error('List unavailable'));
			else
				fetchMembership.mockResolvedValue(
					snapshot([member], variables, {
						totalCount: 42,
						hasNextPage: true
					})
				);
			search.mockResolvedValue(suggestions([user, otherUser]));
			clickButton('Add member');
			enterEmail('Example');
			await vi.advanceTimersByTimeAsync(300);
			expect(dialog()?.textContent).toContain(user.email);
			expect(dialog()?.textContent).toContain(otherUser.email);

			enterEmail('Other');
			await vi.advanceTimersByTimeAsync(300);
			expect(fetchMembership).toHaveBeenCalledTimes(1);
		} finally {
			consoleError.mockRestore();
		}
	}
);

test('ignores stale suggestions during the next debounce and stale errors after a newer result', async () => {
	vi.useFakeTimers();
	const oldError = Promise.withResolvers<unknown>();
	const oldResults = Promise.withResolvers<unknown>();
	search
		.mockReturnValueOnce(oldError.promise)
		.mockReturnValueOnce(oldResults.promise)
		.mockResolvedValueOnce(suggestions([otherUser]));

	clickButton('Add member');
	enterEmail('First');
	await vi.advanceTimersByTimeAsync(300);
	enterEmail('Second');
	await vi.advanceTimersByTimeAsync(300);
	flushSync();
	expect(dialog()?.textContent).toContain('Searching for users');

	enterEmail('Newest');
	oldResults.resolve(suggestions([user]));
	await vi.advanceTimersByTimeAsync(299);
	flushSync();
	expect(dialog()?.textContent).not.toContain(user.email);
	await vi.advanceTimersByTimeAsync(1);
	flushSync();
	expect(dialog()?.textContent).toContain(otherUser.email);
	oldError.reject(new Error('Directory unavailable'));
	await vi.advanceTimersByTimeAsync(0);
	flushSync();
	expect(dialog()?.textContent).toContain(otherUser.email);
	expect(dialog()?.textContent).not.toContain('Could not load suggestions');
});

const addedMember = {
	addTeamMember: { member: { team: { slug: variables.team }, user: otherUser, role: 'MEMBER' } }
};

test('submits a manually entered email after suggestion lookup fails', async () => {
	vi.useFakeTimers();
	search.mockResolvedValue({ errors: [{ message: 'Directory unavailable' }] });
	mutate.mockResolvedValue({ data: addedMember });
	clickButton('Add member');
	enterEmail(otherUser.email.toUpperCase());
	await vi.advanceTimersByTimeAsync(300);
	flushSync();
	expect(dialog()?.textContent).toContain('Could not load suggestions');
	clickButton('Add member', dialog()!);
	await vi.advanceTimersByTimeAsync(0);
	flushSync();
	expect(lookup).toHaveBeenCalledExactlyOnceWith({
		policy: 'NoCache',
		variables: { email: otherUser.email.toUpperCase() }
	});
	expect(mutate).toHaveBeenCalledExactlyOnceWith({
		input: { role: 'MEMBER', teamSlug: variables.team, userEmail: otherUser.email }
	});
	expect(dialog()).toBeNull();
	expect(refresh).toHaveBeenCalledTimes(1);
});

test.each([
	[{ source: DataSource.Network, data: { user: otherUser } }, 'Could not verify the email address'],
	[exactUser(otherUser, 'NAIS'), 'Only tenant users']
])('keeps the draft and does not mutate for an unverified email (%#)', async (result, message) => {
	lookup.mockResolvedValueOnce(result);
	clickButton('Add member');
	const input = enterEmail(otherUser.email);
	const role = changeRole();
	clickButton('Add member', dialog()!);
	await vi.waitFor(() => expect(dialog()?.textContent).toContain(message));
	expect(input.value).toBe(otherUser.email);
	expect(role.value).toBe('OWNER');
	expect(mutate).not.toHaveBeenCalled();
	expect(refresh).not.toHaveBeenCalled();
});

test('prevents duplicate submissions and keeps the draft after an unconfirmed write', async () => {
	const pendingLookup = Promise.withResolvers<unknown>();
	const pendingWrite = Promise.withResolvers<unknown>();
	lookup.mockReturnValueOnce(pendingLookup.promise);
	mutate.mockReturnValueOnce(pendingWrite.promise);
	clickButton('Add member');
	const input = enterEmail(otherUser.email.toUpperCase());
	const role = changeRole();
	clickButton('Add member', dialog()!);
	clickButton('Add member', dialog()!);
	expect(lookup).toHaveBeenCalledTimes(1);
	pendingLookup.resolve(exactUser(otherUser));
	await vi.waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
	clickButton('Add member', dialog()!);
	expect(mutate).toHaveBeenCalledExactlyOnceWith({
		input: { role: 'OWNER', teamSlug: variables.team, userEmail: otherUser.email }
	});
	pendingWrite.resolve({
		data: { addTeamMember: { member: { ...addedMember.addTeamMember.member, role: 'OWNER' } } },
		errors: [{ message: 'Member creation was not confirmed.' }]
	});
	await vi.waitFor(() =>
		expect(dialog()?.textContent).toContain('Check the member list before retrying')
	);
	expect(input.value).toBe(otherUser.email.toUpperCase());
	expect(role.value).toBe('OWNER');
	expect(input.disabled).toBe(false);
	expect(refresh).not.toHaveBeenCalled();
});

test('continues once after a superseded team navigation leaves the original dialog active', async () => {
	const pendingLookup = Promise.withResolvers<unknown>();
	const leaving = Promise.withResolvers<void>();
	const staying = Promise.withResolvers<void>();
	lookup.mockReturnValueOnce(pendingLookup.promise);
	mutate.mockResolvedValue({ data: addedMember });
	clickButton('Add member');
	enterEmail(otherUser.email);
	clickButton('Add member', dialog()!);

	navigating.complete = leaving.promise;
	navigating.to = { params: { team: 'other' } };
	pendingLookup.resolve(exactUser(otherUser));
	await setImmediate();
	expect(mutate).not.toHaveBeenCalled();
	navigating.complete = staying.promise;
	navigating.to = { params: { team: variables.team } };
	leaving.reject(new Error('Navigation superseded'));
	await setImmediate();
	expect(mutate).not.toHaveBeenCalled();
	navigating.complete = null;
	navigating.to = null;
	staying.resolve();

	await vi.waitFor(() => expect(dialog()).toBeNull());
	expect(mutate).toHaveBeenCalledExactlyOnceWith({
		input: { role: 'MEMBER', teamSlug: variables.team, userEmail: otherUser.email }
	});
});

test('ignores exact lookups and writes that complete after switching teams', async () => {
	const oldLookup = Promise.withResolvers<unknown>();
	const saving = Promise.withResolvers<unknown>();
	lookup.mockReturnValueOnce(oldLookup.promise);
	mutate.mockReturnValueOnce(saving.promise);
	clickButton('Add member');
	enterEmail(otherUser.email);
	clickButton('Add member', dialog()!);

	const nextRefresh = navigate({ ...variables, team: 'other' });
	expect(dialog()).toBeNull();
	clickButton('Add member');
	oldLookup.resolve(exactUser(otherUser));
	await setImmediate();
	expect(dialog()!.querySelector('input')?.value).toBe('');
	expect(mutate).not.toHaveBeenCalled();

	enterEmail(otherUser.email);
	clickButton('Add member', dialog()!);
	await vi.waitFor(() =>
		expect(mutate).toHaveBeenCalledExactlyOnceWith({
			input: { role: 'MEMBER', teamSlug: 'other', userEmail: otherUser.email }
		})
	);
	const latestRefresh = navigate({ ...variables, team: 'latest' });
	clickButton('Add member');
	const nextDialog = dialog();
	saving.resolve({
		data: {
			addTeamMember: { member: { ...addedMember.addTeamMember.member, team: { slug: 'other' } } }
		}
	});
	await setImmediate();
	expect(dialog()).toBe(nextDialog);
	expect(latestRefresh).not.toHaveBeenCalled();
	expect(nextRefresh).not.toHaveBeenCalled();
	expect(refresh).not.toHaveBeenCalled();
});

function changeRole() {
	const select = dialog()!.querySelector('select')!;
	select.value = 'OWNER';
	select.dispatchEvent(new Event('change', { bubbles: true }));
	flushSync();
	return select;
}

test('keeps the selected role and shows the GraphQL error without refreshing', async () => {
	mutate.mockResolvedValue({
		data: { setTeamMemberRole: { member: { role: 'OWNER' } } },
		errors: [{ message: 'Not allowed to change this role' }]
	});
	clickButton('Edit member');
	changeRole();

	await vi.waitFor(() => {
		expect(dialog()?.querySelector('[role="alert"]')?.textContent ?? '').toContain(
			'Not allowed to change this role'
		);
	});
	expect(dialog()?.querySelector('select')?.value).toBe('OWNER');
	expect(refresh).not.toHaveBeenCalled();

	mutate.mockResolvedValue({ data: { setTeamMemberRole: { member: { role: 'OWNER' } } } });
	clickButton('Retry role change', dialog()!);
	await vi.waitFor(() => expect(dialog()).toBeNull());
	expect(mutate).toHaveBeenLastCalledWith({
		input: { teamSlug: variables.team, userEmail: user.email, role: 'OWNER' }
	});
});

test.each([
	{
		result: { data: null, errors: [{ message: 'Cannot remove the last team owner' }] },
		message: 'Cannot remove the last team owner'
	},
	{
		result: { data: { removeTeamMember: { team: null } }, errors: null },
		message: 'The API did not confirm the member removal.'
	}
])('keeps the removal dialog open without refreshing: $message', async ({ result, message }) => {
	mutate.mockResolvedValue(result);
	clickButton('Delete member');
	clickButton('Delete', dialog()!);

	await vi.waitFor(() => {
		expect(dialog()?.querySelector('[role="alert"]')?.textContent ?? '').toContain(message);
	});
	expect(dialog()?.textContent).toContain(user.name);
	expect(refresh).not.toHaveBeenCalled();
});

test('allows another removal attempt after a rejected request', async () => {
	const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
	mutate
		.mockRejectedValueOnce(new Error('Network failed'))
		.mockResolvedValueOnce({ data: { removeTeamMember: { team: { slug: variables.team } } } });
	clickButton('Delete member');
	clickButton('Delete', dialog()!);

	try {
		await vi.waitFor(() => {
			expect(dialog()?.querySelector('[role="alert"]')?.textContent ?? '').toContain(
				'Unable to remove the member'
			);
		});
		expect(refresh).not.toHaveBeenCalled();
		clickButton('Delete', dialog()!);
		await vi.waitFor(() => expect(dialog()).toBeNull());
		expect(refresh).toHaveBeenCalledTimes(1);
	} finally {
		consoleError.mockRestore();
	}
});

const changes = [
	{
		action: 'Edit member',
		submit: changeRole,
		result: { setTeamMemberRole: { member: { role: 'OWNER' } } },
		updatedMembers: [{ ...member, role: 'OWNER' }]
	},
	{
		action: 'Delete member',
		submit: () => clickButton('Delete', dialog()!),
		result: { removeTeamMember: { team: { slug: variables.team } } },
		updatedMembers: []
	}
] as const;

test.each(changes)(
	'$action closes the dialog and updates the list after success',
	async (scenario) => {
		const pending = Promise.withResolvers<{ data: typeof scenario.result; errors: null }>();
		mutate.mockReturnValue(pending.promise);
		refresh.mockImplementation(async () => {
			const updated = snapshot([...scenario.updatedMembers]);
			members.set(updated);
			return updated;
		});
		clickButton(scenario.action);
		const control = scenario.submit();
		expect(control.disabled).toBe(true);
		expect(refresh).not.toHaveBeenCalled();
		pending.resolve({ data: scenario.result, errors: null });

		await vi.waitFor(() => {
			expect(dialog()).toBeNull();
			expect(refresh).toHaveBeenCalledTimes(1);
		});
		if (scenario.updatedMembers.length) {
			expect(document.body.textContent).toContain('OWNER');
		} else {
			expect(document.body.textContent).not.toContain(user.email);
		}
	}
);

test('reports a failed refresh separately after a successful role change', async () => {
	mutate.mockResolvedValue({ data: { setTeamMemberRole: { member: { role: 'OWNER' } } } });
	refresh.mockImplementation(async () => {
		const result = { ...snapshot(), data: null, errors: [{ message: 'List unavailable' }] };
		members.set(result);
		return result;
	});
	clickButton('Edit member');
	changeRole();

	await vi.waitFor(() => {
		expect(dialog()).toBeNull();
		expect(document.querySelector('[role="status"]')?.textContent ?? '').toContain(
			'The member role was updated, but the member list could not be refreshed'
		);
	});
	expect(document.querySelector('[role="status"]')?.textContent).toContain('List unavailable');
	expect(document.querySelector('[role="alert"]')).toBeNull();
});

test('discards the failed removal dialog when navigating to another team', async () => {
	mutate
		.mockResolvedValueOnce({ data: null, errors: [{ message: 'Removal rejected' }] })
		.mockResolvedValueOnce({ data: { removeTeamMember: { team: { slug: 'other' } } } });
	clickButton('Delete member');
	clickButton('Delete', dialog()!);
	await vi.waitFor(() => expect(dialog()?.textContent).toContain('Removal rejected'));

	navigate({ ...variables, team: 'other' }, { ...member, user: otherUser });
	expect(dialog()).toBeNull();

	clickButton('Delete member');
	expect(dialog()?.textContent).toContain(otherUser.name);
	clickButton('Delete', dialog()!);
	await vi.waitFor(() => expect(dialog()).toBeNull());
	expect(mutate).toHaveBeenLastCalledWith({
		input: { teamSlug: 'other', userEmail: otherUser.email }
	});
});

test.each(changes)(
	'$action completing after navigation leaves the new dialog and list alone',
	async (scenario) => {
		const pending = Promise.withResolvers<{ data: typeof scenario.result }>();
		mutate.mockReturnValue(pending.promise);
		clickButton(scenario.action);
		scenario.submit();

		const nextRefresh = navigate({ ...variables, team: 'other' }, { ...member, user: otherUser });
		clickButton('Delete member');
		const nextDialog = dialog();
		expect(nextDialog?.textContent).toContain(otherUser.name);
		pending.resolve({ data: scenario.result });
		await setImmediate();
		flushSync();

		expect(dialog()).toBe(nextDialog);
		expect(nextRefresh).not.toHaveBeenCalled();
		expect(refresh).not.toHaveBeenCalled();
	}
);

test('does not refresh after the page is destroyed with a role change in flight', async () => {
	const pending = Promise.withResolvers<{ data: (typeof changes)[0]['result'] }>();
	mutate.mockReturnValue(pending.promise);
	clickButton('Edit member');
	changeRole();

	await unmount(component!);
	component = undefined;
	pending.resolve({ data: changes[0].result });
	await setImmediate();
	expect(refresh).not.toHaveBeenCalled();
});

test('refreshes the current page and sort order in the same team without carrying a late warning to another list', async () => {
	const removal = Promise.withResolvers<{ data: (typeof changes)[1]['result'] }>();
	mutate.mockReturnValue(removal.promise);
	clickButton('Delete member');
	clickButton('Delete', dialog()!);

	const nextVariables = {
		...variables,
		after: 'cursor',
		orderBy: { field: 'EMAIL', direction: 'DESC' }
	};
	const navigation = Promise.withResolvers<void>();
	navigating.complete = navigation.promise;
	removal.resolve({ data: changes[1].result });
	await setImmediate();
	expect(refresh).not.toHaveBeenCalled();

	const nextRefresh = navigate(nextVariables);
	const response = Promise.withResolvers<unknown>();
	nextRefresh.mockReturnValue(response.promise);
	navigating.complete = null;
	navigation.resolve();
	await vi.waitFor(() =>
		expect(nextRefresh).toHaveBeenCalledWith(
			expect.objectContaining({ policy: 'NetworkOnly', variables: nextVariables })
		)
	);
	expect(refresh).not.toHaveBeenCalled();

	navigate(variables);
	response.resolve({ source: DataSource.Network, errors: [{ message: 'Old list unavailable' }] });
	await setImmediate();
	flushSync();
	expect(document.body.textContent).not.toContain('could not be refreshed');
});
