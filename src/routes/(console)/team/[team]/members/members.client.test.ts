import { flushSync, mount, unmount, type ComponentProps } from 'svelte';
import { readable, writable } from 'svelte/store';
import MembersPage from './+page.svelte';

const { mutate } = vi.hoisted(() => ({ mutate: vi.fn() }));
const user = { id: 'user-id', name: 'Example User', email: 'user@example.com' };
const member = { role: 'MEMBER', user };
const variables = {
	team: 'example',
	first: 25,
	after: '',
	orderBy: { field: 'NAME', direction: 'ASC' }
};

vi.mock('$app/state', () => ({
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

function snapshot(members = [member]) {
	return {
		data: {
			team: {
				slug: variables.team,
				members: {
					edges: members.map((node) => ({ node })),
					pageInfo: { totalCount: members.length, hasNextPage: false, hasPreviousPage: false }
				}
			}
		},
		variables,
		errors: null
	};
}

let cleanup: () => Promise<void>;
const members = writable(snapshot());
const refresh = vi.fn();

beforeEach(() => {
	vi.stubGlobal('matchMedia', () => ({
		matches: false,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	}));
	members.set(snapshot());
	refresh.mockResolvedValue(snapshot());
	const component = mount(MembersPage, {
		target: document.body,
		props: {
			params: { team: variables.team },
			data: {
				viewerIsOwner: true,
				UserInfo: readable({ data: null }),
				Members: { ...members, fetch: refresh }
			} as unknown as ComponentProps<typeof MembersPage>['data']
		}
	});
	cleanup = () => unmount(component);
	flushSync();
});

afterEach(async () => {
	await cleanup();
	vi.resetAllMocks();
	vi.unstubAllGlobals();
});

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

test.each([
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
])('$action closes the dialog and updates the list after success', async (scenario) => {
	const pending = Promise.withResolvers<{ data: typeof scenario.result; errors: null }>();
	mutate.mockReturnValue(pending.promise);
	refresh.mockImplementation(async () => {
		const updated = snapshot(scenario.updatedMembers);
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
});

test('reports a failed refresh separately after a successful role change', async () => {
	mutate.mockResolvedValue({ data: { setTeamMemberRole: { member: { role: 'OWNER' } } } });
	refresh.mockResolvedValue({ data: null, errors: [{ message: 'List unavailable' }] });
	clickButton('Edit member');
	changeRole();

	await vi.waitFor(() => {
		expect(dialog()).toBeNull();
		expect(document.querySelector('[role="status"]')?.textContent ?? '').toContain(
			'The member role was updated, but the member list could not be refreshed'
		);
	});
});
