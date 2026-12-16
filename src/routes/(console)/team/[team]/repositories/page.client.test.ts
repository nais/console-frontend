import { DataSource } from 'houdini/runtime/types';
import { flushSync, mount, unmount, type ComponentProps } from 'svelte';
import { fromStore, readable, writable } from 'svelte/store';
import RepositoriesPage from './+page.svelte';

const { add, remove } = vi.hoisted(() => ({ add: vi.fn(), remove: vi.fn() }));
const refresh = vi.fn();
const repo = { id: 'existing', name: 'example/existing', team: { slug: 'example' } };
const newRepo = 'example/new';
const variables = { team: repo.team.slug, first: 25, after: '', filter: { name: 'example' } };
const snapshot = {
	data: {
		team: {
			repositories: {
				edges: [{ node: repo }],
				pageInfo: { totalCount: 1, hasNextPage: false, hasPreviousPage: false }
			}
		}
	},
	variables,
	errors: null,
	source: DataSource.Network
};
const added = { addRepositoryToTeam: { repository: { name: newRepo } } };
const removed = { removeRepositoryFromTeam: { success: true } };
const repositories = writable<{
	data: typeof snapshot.data | null;
	variables: typeof variables;
	errors: { message: string }[] | null;
	source: typeof snapshot.source;
}>(snapshot);
const initialStore = { team: variables.team, subscribe: repositories.subscribe, fetch: refresh };
const routeStore = fromStore(writable(initialStore));

vi.mock('$app/state', () => ({
	page: { url: new URL('https://console.test/team/example/repositories') }
}));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('#lib/domain/activity/TeamActivityCard.svelte', () => ({ default: vi.fn() }));
vi.mock('$houdini', async () => ({
	...(await import('$houdini/graphql/enums')),
	graphql: (document: string) => {
		if (document.includes('mutation AddRepository')) return { mutate: add };
		if (document.includes('mutation RemoveRepository')) return { mutate: remove };
		return { ...readable({ data: null, errors: null }), fetch: vi.fn() };
	}
}));

let component: ReturnType<typeof RepositoriesPage> | undefined;

beforeEach(() => {
	vi.stubGlobal('matchMedia', () => ({
		matches: false,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	}));
	repositories.set(snapshot);
	routeStore.current = initialStore;
	refresh.mockResolvedValue(snapshot);
	component = mount(RepositoriesPage, {
		target: document.body,
		props: {
			params: { team: variables.team },
			get data() {
				return {
					teamSlug: routeStore.current.team,
					viewerIsMember: true,
					Repositories: routeStore.current
				} as unknown as ComponentProps<typeof RepositoriesPage>['data'];
			}
		}
	});
	flushSync();
});

afterEach(async () => {
	if (component) await unmount(component);
	vi.restoreAllMocks();
	vi.resetAllMocks();
	vi.unstubAllGlobals();
});

function button(name: string, root: ParentNode = document) {
	const control = [...root.querySelectorAll('button')].find(
		(element) => (element.getAttribute('aria-label') ?? element.textContent?.trim()) === name
	);
	expect(control).toBeDefined();
	return control!;
}

function dialog() {
	return document.querySelector<HTMLElement>('[role="dialog"][data-state="open"]');
}

function submitAdd() {
	button('Add Repository').click();
	flushSync();
	const input = dialog()!.querySelector('input')!;
	input.value = newRepo;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	const submit = button('Add', dialog()!);
	submit.click();
	flushSync();
	return submit;
}

function submitRemove() {
	const submit = button('Remove repository');
	submit.click();
	flushSync();
	return submit;
}

function loadOtherTeam() {
	const team = 'other';
	const nextRepo = { id: 'other-repo', name: 'other/repository', team: { slug: team } };
	const next = {
		...snapshot,
		data: {
			team: { repositories: { ...snapshot.data.team.repositories, edges: [{ node: nextRepo }] } }
		},
		variables: { ...variables, team }
	};
	const fetch = vi.fn().mockResolvedValue(next);
	routeStore.current = { team, ...readable(next), fetch };
	return fetch;
}

test.each([
	{
		result: { data: added, errors: [{ message: 'Not allowed to add this repository' }] },
		message: 'Not allowed to add this repository'
	},
	{
		result: { data: { addRepositoryToTeam: { repository: null } }, errors: null },
		message: 'The API did not confirm the repository addition.'
	}
])('keeps the add dialog and input on failure: $message', async ({ result, message }) => {
	add.mockResolvedValue(result);
	submitAdd();

	await vi.waitFor(() =>
		expect(dialog()?.querySelector('[role="alert"]')?.textContent ?? '').toContain(message)
	);
	expect(dialog()?.querySelector('input')?.value).toBe(newRepo);
	expect(document.body.textContent).not.toContain('added successfully');
	expect(refresh).not.toHaveBeenCalled();
});

test.each([
	{
		result: { data: removed, errors: [{ message: 'Not allowed to remove this repository' }] },
		message: 'Not allowed to remove this repository'
	},
	{
		result: { data: { removeRepositoryFromTeam: { success: false } }, errors: null },
		message: 'The API did not confirm the repository removal.'
	}
])('reports a removal failure without refreshing: $message', async ({ result, message }) => {
	remove.mockResolvedValue(result);
	const submit = submitRemove();

	await vi.waitFor(() =>
		expect(document.querySelector('[role="alert"]')?.textContent ?? '').toContain(message)
	);
	expect(document.body.textContent).not.toContain('removed successfully');
	expect(refresh).not.toHaveBeenCalled();
	expect(submit.disabled).toBe(false);
});

test.each([
	{ action: 'added', name: newRepo, mutate: add, data: added, submit: submitAdd },
	{ action: 'removed', name: repo.name, mutate: remove, data: removed, submit: submitRemove }
])('reports a confirmed repository $action and refreshes once', async (scenario) => {
	const pending = Promise.withResolvers<{ data: typeof scenario.data; errors: null }>();
	scenario.mutate.mockReturnValue(pending.promise);
	const control = scenario.submit();

	expect(control.disabled).toBe(true);
	control.click();
	if (scenario.action === 'added') {
		control.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
	}
	expect(scenario.mutate).toHaveBeenCalledExactlyOnceWith({
		team: variables.team,
		repository: scenario.name
	});
	expect(document.body.textContent).not.toContain('successfully');
	expect(refresh).not.toHaveBeenCalled();

	pending.resolve({ data: scenario.data, errors: null });
	await vi.waitFor(() => {
		expect(dialog()).toBeNull();
		expect(document.querySelector('[role="status"]')?.textContent ?? '').toContain(
			`${scenario.name} ${scenario.action} successfully`
		);
		expect(refresh).toHaveBeenCalledExactlyOnceWith({ policy: 'NetworkOnly', variables });
	});
});

test('allows a retry after a rejected removal and clears the previous error', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	remove
		.mockRejectedValueOnce(new Error('Network failed'))
		.mockResolvedValueOnce({ data: removed });
	submitRemove();

	await vi.waitFor(() =>
		expect(document.querySelector('[role="alert"]')?.textContent ?? '').toContain(
			'Unable to remove'
		)
	);
	expect(refresh).not.toHaveBeenCalled();

	submitRemove();
	await vi.waitFor(() => expect(document.body.textContent).toContain('removed successfully'));
	expect(document.querySelector('[role="alert"]')).toBeNull();
});

test('does not carry a removal error to another team', async () => {
	remove.mockResolvedValue({ data: null, errors: [{ message: 'Cannot remove this repository' }] });
	submitRemove();
	await vi.waitFor(() => expect(document.querySelector('[role="alert"]')).not.toBeNull());

	loadOtherTeam();
	flushSync();

	expect(document.querySelector('[role="alert"]')).toBeNull();
	expect(button('Remove repository').disabled).toBe(false);
});

test('does not apply an in-flight addition to another team’s list or dialog', async () => {
	const first = Promise.withResolvers<{ data: typeof added }>();
	const second = Promise.withResolvers<{ data: null; errors: { message: string }[] }>();
	add.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
	submitAdd();

	const otherRefresh = loadOtherTeam();
	flushSync();
	expect(dialog()).toBeNull();
	const otherSubmit = submitAdd();
	expect(add).toHaveBeenLastCalledWith({ team: 'other', repository: newRepo });
	expect(otherSubmit.disabled).toBe(true);

	first.resolve({ data: added });
	await first.promise;
	flushSync();
	expect(otherRefresh).not.toHaveBeenCalled();
	expect(document.body.textContent).not.toContain('added successfully');
	expect(dialog()?.querySelector('input')?.value).toBe(newRepo);
	expect(otherSubmit.disabled).toBe(true);

	second.resolve({ data: null, errors: [{ message: 'Cannot add to this team' }] });
	await vi.waitFor(() =>
		expect(dialog()?.querySelector('[role="alert"]')?.textContent ?? '').toContain(
			'Cannot add to this team'
		)
	);
	expect(otherSubmit.disabled).toBe(false);
});

test('does not refresh another team when navigation and a confirmed removal settle together', async () => {
	const mutation = Promise.withResolvers<{ data: typeof removed }>();
	remove.mockReturnValue(mutation.promise);
	submitRemove();

	mutation.resolve({ data: removed });
	const otherRefresh = loadOtherTeam();
	await mutation.promise;
	flushSync();

	expect(refresh).not.toHaveBeenCalled();
	expect(otherRefresh).not.toHaveBeenCalled();
});

test('does not refresh the list when a removal completes after leaving the page', async () => {
	const mutation = Promise.withResolvers<{ data: typeof removed }>();
	remove.mockReturnValue(mutation.promise);
	submitRemove();

	await unmount(component!);
	component = undefined;
	mutation.resolve({ data: removed });
	await mutation.promise;
	flushSync();

	expect(refresh).not.toHaveBeenCalled();
});

test('keeps the add draft when filtering the same team and refreshes the new list', async () => {
	const mutation = Promise.withResolvers<{ data: typeof added }>();
	add.mockReturnValue(mutation.promise);
	submitAdd();

	const next = { ...snapshot, variables: { ...variables, filter: { name: 'another filter' } } };
	const fetch = vi.fn().mockResolvedValue(next);
	routeStore.current = { team: variables.team, ...readable(next), fetch };
	flushSync();
	expect(dialog()?.querySelector('input')?.value).toBe(newRepo);
	expect(button('Add', dialog()!).disabled).toBe(true);

	mutation.resolve({ data: added });
	await vi.waitFor(() => expect(dialog()).toBeNull());
	expect(refresh).not.toHaveBeenCalled();
	expect(fetch).toHaveBeenCalledExactlyOnceWith({
		policy: 'NetworkOnly',
		variables: next.variables
	});
});

test('reports a failed refresh for the affected list until the route loads another list', async () => {
	add.mockResolvedValue({ data: added });
	const failedRefresh = { ...snapshot, data: null, errors: [{ message: 'List unavailable' }] };
	refresh.mockImplementation(async () => {
		repositories.set(failedRefresh);
		return failedRefresh;
	});
	submitAdd();

	await vi.waitFor(() => {
		expect(dialog()).toBeNull();
		expect(document.body.textContent).toContain('the repository list could not be refreshed');
	});
	expect(document.querySelector('[role="alert"]')?.textContent).toContain('List unavailable');
	expect(document.querySelectorAll('[role="alert"]')).toHaveLength(1);
	expect(document.querySelector('[role="status"]')?.textContent ?? '').toContain(
		'added successfully, but the repository list could not be refreshed'
	);

	routeStore.current = {
		team: variables.team,
		...readable({
			...snapshot,
			variables: { ...variables, filter: { name: 'another filter' } }
		}),
		fetch: refresh
	};
	flushSync();
	expect(document.body.textContent).not.toContain('the repository list could not be refreshed');

	routeStore.current = {
		team: variables.team,
		...readable({ ...snapshot, data: null, errors: [{ message: 'Could not load repositories' }] }),
		fetch: refresh
	};
	flushSync();
	expect(document.querySelector('[role="alert"]')?.textContent ?? '').toContain(
		'Could not load repositories'
	);
});
