import { DataSource } from 'houdini/runtime/types';
import { setImmediate } from 'node:timers/promises';
import { flushSync, mount, unmount, type ComponentProps } from 'svelte';
import { fromStore, readable, writable } from 'svelte/store';
import MembersPage from './+page.svelte';

const { mutate, navigating } = vi.hoisted(() => ({
	mutate: vi.fn(),
	navigating: { complete: null as Promise<void> | null }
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
vi.mock('$houdini', async () => ({
	...(await import('$houdini/graphql/enums')),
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

function snapshot(members = [member], listVariables = variables) {
	return {
		data: {
			team: {
				slug: listVariables.team,
				members: {
					edges: members.map((node) => ({ node })),
					pageInfo: { totalCount: members.length, hasNextPage: false, hasPreviousPage: false }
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
	route.current = initialRoute;
	members.set(snapshot());
	refresh.mockResolvedValue(snapshot());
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
		expect(nextRefresh).toHaveBeenCalledWith({ policy: 'NetworkOnly', variables: nextVariables })
	);
	expect(refresh).not.toHaveBeenCalled();

	navigate(variables);
	response.resolve({ source: DataSource.Network, errors: [{ message: 'Old list unavailable' }] });
	await setImmediate();
	flushSync();
	expect(document.body.textContent).not.toContain('could not be refreshed');
});
