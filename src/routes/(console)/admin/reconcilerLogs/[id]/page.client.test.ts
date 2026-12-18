import { UserInfoStore, type ReconcilerLogs$input } from '$houdini';
import { buildSchema, graphql, GraphQLSchema } from 'graphql';
import { readFileSync } from 'node:fs';
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, get, writable } from 'svelte/store';
import type { PageProps } from './$types';
import { load } from './+page';
import LogsPage from './+page.svelte';

const { page } = vi.hoisted(() => ({ page: { url: new URL('https://console.test') } }));
vi.mock('$app/state', () => ({ page }));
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

type Outcome = 'success' | 'team-error' | 'partial' | 'network-error';

function fixture(total = 41) {
	let outcome: Outcome = 'success';
	const requests: ReconcilerLogs$input[] = [];
	const fetch = vi.fn<typeof globalThis.fetch>(async (_input, init) => {
		const { query, variables } = JSON.parse(String(init?.body));
		const { id, first, after, before, last }: ReconcilerLogs$input = variables;
		requests.push(variables);
		if (outcome === 'network-error') throw new TypeError('Connection lost');
		const start = last ? Math.max(0, Number(before) - 1 - last) : Number(after ?? 0);
		const end = last ? Number(before) - 1 : Math.min(start + (first ?? 20), total);
		const result = await graphql({
			schema,
			source: query,
			variableValues: variables,
			rootValue: {
				node: {
					__typename: 'Reconciler',
					id,
					name: id,
					displayName: id,
					description: id,
					enabled: true,
					errors: {
						pageInfo: {
							hasNextPage: end < total,
							hasPreviousPage: start > 0,
							startCursor: end > start ? String(start + 1) : null,
							endCursor: end > start ? String(end) : null,
							totalCount: total,
							pageStart: end > start ? start + 1 : 0,
							pageEnd: end
						},
						edges: Array.from({ length: end - start }, (_, offset) => {
							const position = start + offset + 1;
							return {
								cursor: String(position),
								node: {
									id: `${id}-${position}`,
									correlationID: `${id}-${position}`,
									message: `${id} log ${position}`,
									createdAt: '2026-01-01T10:00:00Z',
									team: () => {
										if (outcome === 'team-error') throw new Error('Team lookup failed');
										return { id: 'test-team', slug: 'test-team' };
									}
								}
							};
						})
					}
				}
			}
		});
		return Response.json(
			outcome === 'partial' ? { ...result, errors: [{ message: 'Incomplete response' }] } : result
		);
	});

	vi.stubGlobal('fetch', fetch);
	onTestFinished(() => {
		vi.unstubAllGlobals();
	});

	async function loadData(id: string): Promise<PageProps['data']> {
		type LoadEvent = Parameters<typeof load>[0];
		const parentData: Awaited<ReturnType<LoadEvent['parent']>> = {
			UserInfo: new UserInfoStore(),
			reconcilerStatus: { owner: null, confirmed: null, error: null },
			isAdmin: true,
			legacyDeployDisabled: false,
			tenantName: 'test',
			githubOrganization: 'test',
			theme: 'light',
			holidaySeason: false,
			holidayThemeDisabled: false,
			userAgent: '',
			meta: {}
		};
		page.url = new URL(`https://console.test/admin/reconcilerLogs/${id}#logs`);
		const event: Pick<LoadEvent, 'params' | 'url' | 'fetch' | 'parent'> = {
			params: { id },
			url: page.url,
			fetch,
			parent: async () => parentData
		};
		return { ...parentData, ...(await load(event as LoadEvent)) };
	}

	return {
		requests,
		loadData,
		setOutcome: (value: Outcome) => (outcome = value),
		holdNextRequest() {
			const waiting = Promise.withResolvers<void>();
			const started = Promise.withResolvers<void>();
			const respond = fetch.getMockImplementation()!;
			fetch.mockImplementationOnce(async (...args) => {
				started.resolve();
				await waiting.promise;
				return respond(...args);
			});
			onTestFinished(() => waiting.resolve());
			return { started: started.promise, release: waiting.resolve };
		}
	};
}

function showLogs(initialData: PageProps['data']) {
	const target = document.createElement('div');
	document.body.append(target);
	const data = writable(initialData);
	const route = fromStore(data);
	const component = mount(LogsPage, {
		target,
		props: {
			params: { id: get(initialData.ReconcilerLogs).variables!.id },
			get data() {
				return route.current;
			}
		}
	});
	onTestFinished(async () => {
		await unmount(component);
		target.remove();
	});
	flushSync();
	return {
		update: data.set,
		button: (label: string) => target.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`),
		rows: () => [...target.querySelectorAll('tbody tr td:first-child')].map((el) => el.textContent),
		alert: () => target.querySelector('[role="alert"]')?.textContent,
		firstPageLink: () => target.querySelector<HTMLAnchorElement>('a[data-sveltekit-reload]'),
		text: () => target.textContent
	};
}

test('offers a first-page reload when a nested team error removes the data and cursors', async () => {
	const { loadData, setOutcome } = fixture();
	const data = await loadData('nested');
	const logs = showLogs(data);
	logs.button('Next page')!.click();
	await vi.waitFor(() => expect(logs.rows()[0]).toBe('nested log 21'));
	setOutcome('team-error');
	logs.button('Next page')!.click();
	await vi.waitFor(() => expect(get(data.ReconcilerLogs).data?.node).toBeNull());
	const state = get(data.ReconcilerLogs);
	expect(state.errors?.[0]?.path).toEqual(['node', 'errors', 'edges', 0, 'node', 'team']);
	expect(state.pageInfo).toMatchObject({ startCursor: null, endCursor: null });
	await vi.waitFor(() =>
		expect(logs.alert()).toContain('Could not load the requested reconciler logs.')
	);
	expect(logs.button('Next page')).toBeNull();
	expect(logs.text()).not.toContain('No reconciler errors');
	expect(logs.firstPageLink()?.textContent?.trim()).toBe('Load first page');
	expect(logs.firstPageLink()?.getAttribute('href')).toBe('/admin/reconcilerLogs/nested');
});

test('warns about a partial response without presenting the next cursor as a retry', async () => {
	const { loadData, setOutcome, requests } = fixture();
	const logs = showLogs(await loadData('partial'));
	setOutcome('partial');
	logs.button('Next page')!.click();
	await vi.waitFor(() =>
		expect(logs.alert()).toContain('Some reconciler log data could not be loaded.')
	);
	expect(logs.rows()[0]).toBe('partial log 21');
	expect(logs.rows()).toHaveLength(20);
	expect(logs.firstPageLink()).toBeNull();
	expect(logs.alert()).not.toMatch(/retry|try again/i);
	setOutcome('success');
	logs.button('Next page')!.click();
	await vi.waitFor(() => expect(logs.rows()).toEqual(['partial log 41']));
	expect(logs.alert()).toBeUndefined();
	expect(requests.map(({ after }) => after ?? null)).toEqual([null, '20', '40']);
});

test('requires a first-page reset after failing to go back to a cached page', async () => {
	const { loadData, setOutcome, requests, holdNextRequest } = fixture();
	const data = await loadData('warm');
	const logs = showLogs(data);
	logs.button('Next page')!.click();
	await vi.waitFor(() => expect(logs.rows()[0]).toBe('warm log 21'));
	logs.button('Next page')!.click();
	await vi.waitFor(() => expect(logs.rows()).toEqual(['warm log 41']));

	const previous = vi.spyOn(data.ReconcilerLogs, 'loadPreviousPage');
	const held = holdNextRequest();
	const previousButton = logs.button('Previous page')!;
	previousButton.click();
	previousButton.click();
	await held.started;
	flushSync();
	expect(previous).toHaveBeenCalledOnce();
	expect(previousButton.getAttribute('aria-disabled')).toBe('true');
	expect(logs.rows()).toEqual(['warm log 41']);

	setOutcome('network-error');
	held.release();
	await vi.waitFor(() =>
		expect(logs.alert()).toContain('Could not load the requested reconciler logs.')
	);
	expect(logs.rows()).toEqual(['warm log 41']);
	expect(logs.firstPageLink()?.getAttribute('href')).toBe('/admin/reconcilerLogs/warm');
	expect(logs.button('Previous page')).toBeNull();
	expect(logs.button('Next page')).toBeNull();
	expect(requests.map(({ after }) => after ?? null)).toEqual([null, '20', '40', '20']);

	setOutcome('success');
	logs.update(await loadData('warm'));
	flushSync();
	expect(logs.rows()[0]).toBe('warm log 1');
	expect(logs.alert()).toBeUndefined();
	logs.button('Next page')!.click();
	await vi.waitFor(() => expect(logs.rows()[0]).toBe('warm log 21'));
	expect(requests.map(({ after }) => after ?? null)).toEqual([null, '20', '40', '20', null, '20']);
});

test('renders a legitimate empty connection', async () => {
	const { loadData } = fixture(0);
	const logs = showLogs(await loadData('empty'));
	expect(logs.text()).toContain('No reconciler errors at the moment.');
	expect(logs.alert()).toBeUndefined();
});

test('a GraphQL error on the initial load is not an empty connection', async () => {
	const { loadData, setOutcome } = fixture();
	setOutcome('team-error');
	const logs = showLogs(await loadData('initial-graphql'));
	expect(logs.text()).not.toContain('No reconciler errors at the moment.');
	expect(logs.alert()).toContain('Could not load the requested reconciler logs.');
	expect(logs.firstPageLink()).not.toBeNull();
});

test('propagates a rejected initial request to the route error boundary', async () => {
	const { loadData, setOutcome } = fixture();
	setOutcome('network-error');
	await expect(loadData('initial-network')).rejects.toThrow('Connection lost');
});

test('ignores a delayed page failure after switching reconciler', async () => {
	const { loadData, holdNextRequest, setOutcome } = fixture();
	const data = await loadData('old');
	const logs = showLogs(data);
	const held = holdNextRequest();
	const next = vi.spyOn(data.ReconcilerLogs, 'loadNextPage');
	logs.button('Next page')!.click();
	await held.started;
	logs.update(await loadData('new'));
	flushSync();
	setOutcome('network-error');
	held.release();
	await expect(next.mock.results[0]!.value).rejects.toThrow('Connection lost');
	flushSync();
	expect(logs.rows()[0]).toBe('new log 1');
	expect(logs.button('Next page')?.hasAttribute('aria-disabled')).toBe(false);
	expect(logs.alert()).toBeUndefined();
});
