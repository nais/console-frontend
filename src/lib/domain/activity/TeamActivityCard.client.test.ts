import { cache, TeamActivityCardStore, type TeamActivityCard$input } from '$houdini';
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import TeamActivityCard from './TeamActivityCard.svelte';

vi.mock('$app/env', () => ({ browser: true, dev: false }));
vi.mock('$app/environment', () => ({ browser: true, building: false }));
vi.mock('$app/state', () => ({ page: { url: new URL('https://console.test/team/example') } }));
vi.mock('$houdini', async (importOriginal) => {
	const houdini = await importOriginal<typeof import('$houdini')>();
	return {
		...houdini,
		graphql: (document: string) => {
			if (document.includes('query TeamActivityCard')) return new houdini.TeamActivityCardStore();
			if (document.includes('fragment ActivityLogEntryFragment')) {
				return new houdini.ActivityLogEntryFragmentStore();
			}
			throw new Error('Unexpected activity document');
		}
	};
});

const network = vi.fn<(variables: TeamActivityCard$input) => Response | Promise<Response>>();
const team = fromStore(writable('example'));
let cleanup: (() => Promise<void>) | undefined;

function activityPage(
	ids: string[],
	endCursor: string | null = null,
	slug = 'example',
	resourceNames: Record<string, string> = {}
) {
	return {
		team: {
			__typename: 'Team',
			id: slug,
			activityLog: {
				__typename: 'ActivityLogEntryConnection',
				pageInfo: { __typename: 'PageInfo', endCursor, hasNextPage: endCursor !== null },
				edges: ids.map((id) => ({
					__typename: 'ActivityLogEntryEdge',
					node: {
						__typename: 'ConfigCreatedActivityLogEntry',
						id,
						actor: 'audit@example.com',
						createdAt: '2026-01-30T12:00:00Z',
						environmentName: null,
						message: 'Config created',
						resourceName: resourceNames[id] ?? id,
						resourceType: 'CONFIG',
						teamSlug: slug
					}
				}))
			}
		}
	};
}

function response(ids: string[], endCursor?: string, slug?: string) {
	return Response.json({ data: activityPage(ids, endCursor, slug) });
}

function button(name: string) {
	return [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === name);
}

function click(name: string) {
	const control = button(name);
	expect(control).toBeDefined();
	control?.click();
	flushSync();
}

function entries() {
	return [...document.querySelectorAll('strong')].map((item) => item.textContent);
}

const empty = 'No activity log entries found.';
const pagingError = 'Could not load more activity. Select Load more to try again.';

beforeEach(() => {
	team.current = 'example';
	vi.stubGlobal('fetch', (_input: RequestInfo, init: RequestInit) => {
		return network(JSON.parse(String(init.body)).variables);
	});
});

function mountCard() {
	const card = mount(TeamActivityCard, {
		target: document.body,
		props: {
			get teamSlug() {
				return team.current;
			},
			viewAllHref: '/team/example/activity-log',
			filter: { environments: ['dev'] }
		}
	});
	cleanup = () => unmount(card);
}

afterEach(async () => {
	await cleanup?.();
	cleanup = undefined;
	cache.reset();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	network.mockReset();
});

test('shows an initial GraphQL error and retries the same filtered query', async () => {
	network
		.mockReturnValueOnce(Response.json({ errors: [{ message: 'Activity unavailable' }] }))
		.mockReturnValueOnce(response(['first-config', 'second-config', 'first-config']));
	mountCard();

	await expect.poll(() => document.body.textContent).toContain('Activity unavailable');
	expect(document.body.textContent).not.toContain(empty);
	click('Try again');

	await expect.poll(entries).toEqual(['first-config', 'second-config']);
	expect(document.body.textContent).not.toContain('Activity unavailable');
	expect(network.mock.calls).toEqual(
		Array.from({ length: 2 }, () => [
			{ teamSlug: 'example', first: 5, after: null, filter: { environments: ['dev'] } }
		])
	);
});

test('shows an initial transport error instead of an empty list', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	network.mockRejectedValueOnce(new Error('Network unavailable'));
	mountCard();

	await expect.poll(() => button('Try again')).toBeDefined();
	expect(document.body.textContent).toContain('Could not load activity.');
	expect(document.body.textContent).not.toContain(empty);
});

test('shows the empty list only after a successful empty response', async () => {
	network.mockReturnValueOnce(response([]));
	mountCard();

	await expect.poll(() => document.body.textContent).toContain(empty);
	expect(button('Try again')).toBeUndefined();
});

test.each(['transport', 'GraphQL'])(
	'retains the page after a %s error and retries its cursor',
	async (failure) => {
		const pending = Promise.withResolvers<Response>();
		const originalEntries = ['first-config', 'retained-config'];
		if (failure === 'transport') vi.spyOn(console, 'error').mockImplementation(() => {});
		network
			.mockReturnValueOnce(response(originalEntries, 'next'))
			.mockReturnValueOnce(pending.promise)
			.mockReturnValueOnce(response(['first-config', 'last-config', 'last-config']));
		mountCard();

		await expect.poll(entries).toEqual(originalEntries);
		const more = button('Load more');
		more?.click();
		more?.click();
		flushSync();
		await expect.poll(() => button('Loading…')?.disabled).toBe(true);

		if (failure === 'transport') {
			pending.reject(new Error('Pagination network error'));
		} else {
			pending.resolve(
				Response.json({
					data: activityPage(
						['first-config', 'unaccepted-config'],
						'unaccepted-cursor',
						'example',
						{
							'first-config': 'changed-config'
						}
					),
					errors: [{ message: 'Pagination GraphQL error' }]
				})
			);
		}

		await expect.poll(() => document.body.textContent).toContain(pagingError);
		expect(entries()).toEqual(originalEntries);
		expect(button('Load more')?.disabled).toBe(false);
		click('Load more');

		await expect.poll(entries).toEqual([...originalEntries, 'last-config']);
		expect(button('Load more')).toBeUndefined();
		expect(document.body.textContent).not.toContain(pagingError);
		expect(network.mock.calls.map(([{ after }]) => after)).toEqual([null, 'next', 'next']);
	}
);

test('ignores a pending page when switching teams and releases the old subscription', async () => {
	const pending = Promise.withResolvers<Response>();
	const subscribe = TeamActivityCardStore.prototype.subscribe;
	const releases: Array<ReturnType<typeof vi.fn>> = [];
	vi.spyOn(TeamActivityCardStore.prototype, 'subscribe').mockImplementation(function (
		this: TeamActivityCardStore,
		...args
	) {
		const release = vi.fn(subscribe.apply(this, args));
		releases.push(release);
		return release;
	});
	network
		.mockReturnValueOnce(response(['old-config'], 'next'))
		.mockReturnValueOnce(pending.promise)
		.mockReturnValueOnce(response(['new-config'], undefined, 'other'));
	mountCard();

	await expect.poll(entries).toEqual(['old-config']);
	click('Load more');
	await expect.poll(() => network.mock.calls.length).toBe(2);
	expect(releases[1]).not.toHaveBeenCalled();
	team.current = 'other';
	flushSync();
	await expect.poll(entries).toEqual(['new-config']);

	pending.resolve(Response.json({ errors: [{ message: 'Old team error' }] }));
	await expect.poll(() => releases[1].mock.calls.length).toBe(1);
	expect(entries()).toEqual(['new-config']);
	expect(document.body.textContent).not.toContain('Old team error');
});
