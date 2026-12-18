import { JobRunsListStore, TriggerJobFromActionsStore, type JobRunsList$input } from '$houdini';
import { buildSchema, graphql, GraphQLSchema } from 'graphql';
import { readFileSync } from 'node:fs';
import { flushSync, mount, tick, unmount } from 'svelte';
import { get } from 'svelte/store';
import { onTestFinished, vi } from 'vitest';
import Runs from './Runs.svelte';

vi.mock('$app/env', () => ({ browser: true, dev: false }));
vi.mock('$app/environment', () => ({ browser: true, building: false }));

const apiSchema = buildSchema(readFileSync('schema.graphql', 'utf8'), { assumeValid: true });
const schema = new GraphQLSchema({
	...apiSchema.toConfig(),
	directives: apiSchema
		.getDirectives()
		.filter((directive) => !['defer', 'stream'].includes(directive.name)),
	assumeValid: true
});

type Failure = 'partial' | 'graphql' | 'transport';

async function setupRuns(prefix: string, existing: number) {
	const run = (name: string) => ({
		id: `${prefix}-${name}`,
		name,
		startTime: null,
		completionTime: null,
		duration: 0,
		instances: { pageInfo: { totalCount: 0 } },
		status: { message: 'Pending', state: 'PENDING' },
		trigger: { type: 'MANUAL', actor: 'user' }
	});
	let runs = Array.from({ length: existing }, (_, index) => run(`old-${index}`));
	let failure: Failure | undefined;
	let limit: number | undefined;
	let hold: (() => Promise<void>) | undefined;
	const requests: JobRunsList$input[] = [];
	const network = vi.fn<typeof fetch>(async (_input, init) => {
		const { query, variables } = JSON.parse(String(init?.body));
		requests.push(variables);
		const wait = hold;
		hold = undefined;
		if (wait) await wait();
		if (variables.after && failure === 'transport') throw new TypeError('Connection lost');
		const result = await graphql({
			schema,
			source: query,
			variableValues: variables,
			rootValue: {
				team: {
					id: `${prefix}-team`,
					environment: {
						id: `${prefix}-env`,
						job: {
							id: prefix,
							runs: ({
								first,
								last,
								after
							}: Pick<JobRunsList$input, 'first' | 'last' | 'after'>) => {
								if (after && failure === 'graphql') throw new Error('Runs are unavailable');
								const total = limit ?? runs.length;
								const start = last ? Math.max(0, total - last) : Number(after ?? 0);
								const end = Math.min(start + (first ?? last ?? 20), total);
								return {
									edges: runs.slice(start, end).map((node, index) => ({
										node:
											start + index === 20 && failure === 'partial'
												? {
														...node,
														startTime: () => {
															throw new Error('Start time is unavailable');
														}
													}
												: node,
										cursor: String(start + index + 1)
									})),
									pageInfo: {
										totalCount: total,
										hasNextPage: end < total,
										hasPreviousPage: start > 0,
										startCursor: end > start ? String(start) : null,
										endCursor: end > start ? String(end) : null
									}
								};
							}
						}
					}
				},
				triggerJob: () => {
					const node = run('new');
					runs = [node, ...runs];
					return { job: { id: prefix }, jobRun: node };
				}
			}
		});
		return Response.json(result);
	});
	vi.stubGlobal('fetch', network);
	onTestFinished(() => {
		vi.unstubAllGlobals();
	});
	const store = new JobRunsListStore();
	await store.fetch({
		fetch: network,
		policy: 'NetworkOnly',
		variables: { team: prefix, env: 'dev', job: prefix }
	});
	return {
		store,
		network,
		requests,
		runIDs: () => runs.map((node) => node.id),
		setFailure: (value?: Failure) => (failure = value),
		setLimit: (value?: number) => (limit = value),
		holdNextRequest() {
			const started = Promise.withResolvers<void>();
			const release = Promise.withResolvers<void>();
			hold = () => {
				started.resolve();
				return release.promise;
			};
			onTestFinished(() => release.resolve());
			return { started: started.promise, resolve: release.resolve, reject: release.reject };
		}
	};
}

test.each([0, 1, 25])(
	'keeps unique run IDs after trigger and polling with %i existing runs',
	async (existing) => {
		const prefix = `job-runs-${existing}`;
		const { store, network, runIDs } = await setupRuns(prefix, existing);
		onTestFinished(store.subscribe(() => {}));
		const snapshots: string[][] = [];
		onTestFinished(
			store.subscribe((value) => {
				snapshots.push(
					value.data?.team?.environment?.job?.runs.edges.map(({ node }) => node.id) ?? []
				);
			})
		);
		await new TriggerJobFromActionsStore().mutate(
			{ teamSlug: prefix, environment: 'dev', jobName: prefix, runName: 'new' },
			{ fetch: network }
		);
		await vi.waitFor(() => {
			expect(
				get(store).data?.team?.environment?.job?.runs.edges.map(({ node }) => node.id)
			).toEqual(runIDs().slice(0, 20));
			expect(get(store).data?.team?.environment?.job?.runs.pageInfo.totalCount).toBe(
				runIDs().length
			);
		});
		await store.fetch({ fetch: network, policy: 'NetworkOnly' });
		await store.fetch({ fetch: network, policy: 'NetworkOnly' });
		if (get(store).data?.team?.environment?.job?.runs.pageInfo.hasNextPage) {
			await store.loadNextPage({ fetch: network });
		}
		expect(get(store).data?.team?.environment?.job?.runs.edges.map(({ node }) => node.id)).toEqual(
			runIDs()
		);
		for (const ids of snapshots) {
			expect(ids).toEqual([...new Set(ids)]);
		}
	}
);

function showRuns(store: JobRunsListStore, jobPath = '/fixture/job') {
	const target = document.createElement('div');
	document.body.append(target);
	const component = mount(Runs, { target, props: { runsQuery: store, jobPath } });
	let destruction: Promise<void> | undefined;
	function destroy() {
		return (destruction ??= unmount(component).then(() => target.remove()));
	}
	onTestFinished(destroy);
	flushSync();
	return {
		destroy,
		refetch: component.refetch,
		rows: () => [...target.querySelectorAll('h3')].map((heading) => heading.textContent),
		button: (label: string) =>
			[...target.querySelectorAll('button')].find((button) => button.textContent.trim() === label),
		text: () => target.textContent
	};
}

const partialWarning = 'Some job run data could not be loaded.';

test.each([21, 41])('keeps partially loaded rows and warns with %i total runs', async (total) => {
	const { store, requests, setFailure } = await setupRuns(`partial-${total}`, total);
	const { button, rows, text, refetch } = showRuns(store);
	setFailure('partial');
	button('Load more runs')!.click();

	await vi.waitFor(() => expect(text()).toContain(partialWarning));
	expect(rows()).toHaveLength(Math.min(40, total));
	expect(rows()).toContain('old-0');
	expect(rows()).toContain('old-20');
	expect(button('Retry loading runs')).toBeUndefined();
	if (total > 40) {
		setFailure();
		button('Load more runs')!.click();
		await vi.waitFor(() => expect(rows()).toHaveLength(total));
		expect(requests.at(-1)?.after).toBe('40');
		expect(text()).toContain(partialWarning);
	} else {
		expect(button('Load more runs')).toBeUndefined();
		await refetch();
		expect(text()).toContain(partialWarning);
		setFailure();
		await refetch();
		expect(text()).toContain(partialWarning);
		expect(rows()).toHaveLength(total);
	}
});

test.each([
	['transport', 'The request to load more job runs failed.'],
	['graphql', 'Runs are unavailable']
] as const)('retries the same page after a %s failure', async (failure, message) => {
	const { store, requests, setFailure } = await setupRuns(failure, 21);
	const { button, rows, text } = showRuns(store);
	const initialRows = rows();
	setFailure(failure);
	const loadMore = button('Load more runs')!;
	loadMore.click();
	loadMore.click();

	await vi.waitFor(() => expect(text()).toContain(message));
	expect(text()).not.toContain(partialWarning);
	expect(rows()).toEqual(initialRows);
	expect(requests.slice(1).map(({ after }) => after)).toEqual(['20']);
	setFailure();
	button('Retry loading runs')!.click();
	await vi.waitFor(() => expect(rows()).toEqual([...initialRows, 'old-20']));
	expect(text()).not.toContain(message);
	expect(requests.slice(1).map(({ after }) => after)).toEqual(['20', '20']);
});

test.each(['polling', 'pagination'] as const)(
	'coalesces explicit refreshes during %s and skips busy polling ticks',
	async (operation) => {
		vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
		onTestFinished(() => {
			vi.useRealTimers();
		});
		const { store, requests, holdNextRequest } = await setupRuns(operation, 41);
		const { button, rows, refetch } = showRuns(store);
		const initialRows = rows();
		const held = holdNextRequest();
		if (operation === 'polling') vi.advanceTimersByTime(10_000);
		else button('Load more runs')!.click();
		await held.started;

		const refreshes = Promise.all([refetch(), refetch()]);
		vi.advanceTimersByTime(10_000);
		await tick();
		expect(button('Load more runs')?.disabled).toBe(true);
		expect(requests).toHaveLength(2);
		expect(rows()).toEqual(initialRows);

		if (operation === 'polling') held.reject(new TypeError('Connection lost'));
		else held.resolve();
		await refreshes;
		await tick();
		const loaded = operation === 'pagination' ? 40 : 20;
		expect(requests.slice(1).map(({ first, after }) => [first, after ?? null])).toEqual([
			[20, operation === 'pagination' ? '20' : null],
			[loaded, null]
		]);
		expect(rows()).toEqual(Array.from({ length: loaded }, (_, index) => `old-${index}`));

		button('Load more runs')!.click();
		await vi.waitFor(() => expect(rows()).toHaveLength(Math.min(loaded + 20, 41)));
		expect(requests.at(-1)?.after).toBe(String(loaded));
	}
);

test('hides a retry failure when a refresh ends the list at the same cursor', async () => {
	const { store, setFailure, setLimit } = await setupRuns('orphaned-retry', 21);
	const { button, refetch, rows, text } = showRuns(store);
	const initialRows = rows();
	setFailure('graphql');
	button('Load more runs')!.click();
	await vi.waitFor(() => expect(button('Retry loading runs')).toBeDefined());

	setLimit(20);
	await refetch();
	await tick();
	expect(rows()).toEqual(initialRows);
	expect(text()).not.toContain('Runs are unavailable');
	expect(button('Retry loading runs')).toBeUndefined();
	expect(button('Load more runs')).toBeUndefined();
});

test('accepts an empty final page without leaving a retry error', async () => {
	const { store, setLimit } = await setupRuns('empty-final-page', 21);
	const { button, refetch, rows, text } = showRuns(store);
	const initialRows = rows();
	setLimit(20);
	button('Load more runs')!.click();
	await vi.waitFor(() => expect(get(store).pageInfo.hasNextPage).toBe(false));
	expect(button('Load more runs')).toBeUndefined();
	expect(rows()).toEqual(initialRows);
	expect(text()).not.toContain(partialWarning);

	setLimit();
	await refetch();
	await tick();
	expect(button('Load more runs')).toBeDefined();
	expect(button('Retry loading runs')).toBeUndefined();
});

test('drops queued and delayed refreshes for a job whose list was destroyed', async () => {
	const oldJob = await setupRuns('old-job', 41);
	const oldList = showRuns(oldJob.store, '/fixture/old-job');
	oldJob.setFailure('partial');
	oldList.button('Load more runs')!.click();
	await vi.waitFor(() => expect(oldList.text()).toContain(partialWarning));

	const held = oldJob.holdNextRequest();
	oldList.button('Load more runs')!.click();
	await held.started;
	const queued = oldList.refetch();
	await oldList.destroy();
	const newJob = await setupRuns('new-job', 1);
	const newList = showRuns(newJob.store, '/fixture/new-job');
	held.resolve();
	await Promise.all([queued, oldList.refetch()]);
	await tick();

	expect(oldJob.requests).toHaveLength(3);
	expect(newJob.requests).toHaveLength(1);
	expect(newList.rows()).toEqual(['old-0']);
	expect(newList.text()).not.toContain(partialWarning);
});
