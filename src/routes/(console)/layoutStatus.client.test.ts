import { reconcilerStatusOwner } from '#lib/reconcilerStatus.js';
import { appVersionUpdated, checkForUpdate, reloadForUpdate } from '#lib/stores/appVersion.js';
import { afterNavigate } from '$app/navigation';
import {
	AdminReconcilerStatusStore,
	RefreshCookieStore,
	UserInfoStore,
	load_UserInfo
} from '$houdini';
import { setClientStarted } from '$houdini/plugins/houdini-svelte/runtime/adapter.js';
import { initClient } from '$houdini/plugins/houdini-svelte/runtime/client.js';
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Layout from '../../../tests/fixtures/ReconcilerStatusLayout.svelte';
import type { LayoutProps } from './$types';
import { load } from './+layout.js';

const { pageState, navigationState } = vi.hoisted(() => ({
	pageState: {
		data: { meta: {} },
		params: {},
		route: { id: '/(console)/admin/reconcilers' },
		status: 200,
		url: new URL('https://console.example.com/team/nais')
	},
	navigationState: { to: null as { url: URL } | null }
}));

vi.mock('$app/env', () => ({ browser: true, dev: false }));
vi.mock('$app/environment', () => ({ browser: true, building: false }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path }));
vi.mock('$app/navigation', () => ({
	afterNavigate: vi.fn(),
	beforeNavigate: vi.fn()
}));
vi.mock('$app/state', () => ({
	page: pageState,
	navigating: navigationState,
	updated: { current: false }
}));
vi.mock('$houdini', async (importOriginal) => {
	const houdini = await importOriginal<typeof import('$houdini')>();
	return {
		...houdini,
		UserInfoStore: class {},
		load_UserInfo: vi.fn(),
		graphql: (document: string) =>
			document.includes('query RefreshCookie')
				? new houdini.RefreshCookieStore()
				: { fetch: vi.fn() }
	};
});
vi.mock('#lib/stores/theme.svelte.js', () => ({ themeSwitch: { theme: 'light' } }));
vi.mock('#lib/stores/appVersion.js', async () => {
	const { writable } = await import('svelte/store');
	return {
		appVersionUpdated: writable(false),
		checkForUpdate: vi.fn().mockResolvedValue(false),
		reloadForUpdate: vi.fn()
	};
});
vi.mock('../Naisdevice.svelte', async () => ({
	default: (await import('@nais/ui')).Heading,
	isNaisdevice: () => false
}));

const initialError = 'Unable to load reconciler status. Try refreshing the page.';
const refreshError = 'Unable to refresh reconciler status. Try refreshing the page.';
let component: ReturnType<typeof Layout> | undefined;
let hidden: boolean;
const network = vi.fn<typeof fetch>();

beforeAll(async () => {
	await initClient();
	setClientStarted();
});

beforeEach(() => {
	vi.useFakeTimers();
	network.mockReset().mockImplementation(async () => status());
	vi.stubGlobal('fetch', network);
	hidden = false;
	vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
	vi.stubGlobal('matchMedia', () => ({
		matches: false,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	}));
	appVersionUpdated.set(false);
	pageState.status = 200;
	pageState.url = new URL('https://console.example.com/team/nais');
	navigationState.to = null;
	vi.mocked(afterNavigate).mockClear();
	vi.mocked(checkForUpdate).mockReset().mockResolvedValue(false);
	vi.mocked(reloadForUpdate).mockClear();
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(async () => {
	if (component) await unmount(component);
	component = undefined;
	document.body.replaceChildren();
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

function viewer(id = 'alice', isAdmin = true) {
	const store = new UserInfoStore();
	const snapshot = (id: string, isAdmin: boolean) => ({
		errors: null,
		data: { me: { __typename: 'User', id, isAdmin, name: 'Test User' } }
	});
	const state = writable(snapshot(id, isAdmin));
	return {
		store: Object.assign(store, state),
		change: (id: string, isAdmin: boolean) => flushSync(() => state.set(snapshot(id, isAdmin)))
	};
}

function data(
	{
		id = 'alice',
		tenantName = 'test',
		isAdmin = true,
		hasErrors = false
	}: {
		id?: string;
		tenantName?: string;
		isAdmin?: boolean;
		hasErrors?: boolean;
	} = {},
	UserInfo = viewer(id, isAdmin).store
): LayoutProps['data'] {
	return {
		legacyDeployDisabled: false,
		UserInfo,
		reconcilerStatus: {
			owner: isAdmin ? reconcilerStatusOwner(tenantName, id) : null,
			confirmed: isAdmin ? { hasErrors, startedAt: Date.now(), checkedAt: Date.now() } : null,
			error: null
		},
		isAdmin,
		tenantName,
		githubOrganization: 'test',
		theme: 'light',
		holidaySeason: false,
		holidayThemeDisabled: false,
		userAgent: '',
		meta: {}
	};
}

function status(totalCount = 0, hasNextPage = false, cursor = 'first') {
	return Response.json({
		data: {
			reconcilers: {
				__typename: 'ReconcilerConnection',
				edges: [
					{
						__typename: 'ReconcilerEdge',
						node: {
							__typename: 'Reconciler',
							id: cursor,
							errors: {
								__typename: 'ReconcilerErrorConnection',
								pageInfo: { __typename: 'PageInfo', totalCount }
							}
						}
					}
				],
				pageInfo: { __typename: 'PageInfo', hasNextPage, endCursor: cursor }
			}
		}
	});
}

function setHidden(value: boolean) {
	hidden = value;
	document.dispatchEvent(new Event('visibilitychange'));
}

function warnings() {
	return [
		...new Set(
			[...document.querySelectorAll('a:has([aria-label="Reconcilers have errors"])')].map((link) =>
				link.getAttribute('href')
			)
		)
	];
}

function renderLayout(initialData: LayoutProps['data']) {
	const current = writable(initialData);
	const state = fromStore(current);
	component = mount(Layout, {
		target: document.body,
		props: {
			get data() {
				return state.current;
			}
		}
	});
	flushSync();
	return current;
}

it.each(['success', 'GraphQL error', 'network rejection'])(
	'releases the pending NoCache cookie refresh after layout destruction on %s',
	async (outcome) => {
		const pending = Promise.withResolvers<Response>();
		network.mockReturnValueOnce(pending.promise);
		const fetch = vi.spyOn(RefreshCookieStore.prototype, 'fetch');
		const subscribe = RefreshCookieStore.prototype.subscribe;
		const unsubscribe = vi.fn();
		const subscription = vi
			.spyOn(RefreshCookieStore.prototype, 'subscribe')
			.mockImplementation(function (this: RefreshCookieStore, ...args) {
				const release = subscribe.apply(this, args);
				return () => {
					release();
					unsubscribe();
				};
			});
		renderLayout(data({ isAdmin: false }));

		await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
		expect(fetch).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ policy: 'NoCache' }));
		expect(network).toHaveBeenCalledOnce();
		expect(JSON.parse(String(network.mock.calls[0]?.[1]?.body)).operationName).toBe(
			'RefreshCookie'
		);
		expect(subscription).toHaveBeenCalledOnce();
		expect(unsubscribe).not.toHaveBeenCalled();

		await unmount(component!);
		component = undefined;
		expect(unsubscribe).not.toHaveBeenCalled();
		if (outcome === 'network rejection') {
			pending.reject(new Error('Cookie refresh failed'));
		} else {
			pending.resolve(
				Response.json(
					outcome === 'success'
						? { data: { me: { __typename: 'User', id: 'alice' } } }
						: { errors: [{ message: 'Cookie refresh failed' }] }
				)
			);
		}
		await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
		expect(unsubscribe).toHaveBeenCalledOnce();
		expect(network).toHaveBeenCalledOnce();
	}
);

it.each([
	{ from: '/team/nais', to: '/vulnerabilities', loading: true },
	{ from: '/team/nais', to: '/cost', loading: false },
	{ from: '/vulnerabilities', to: '/vulnerabilities/teams', loading: false }
])(
	'shows entry feedback from $from to $to without duplicating workspace status',
	({ from, to, loading }) => {
		pageState.url = new URL(from, 'https://console.example.com');
		navigationState.to = { url: new URL(to, pageState.url) };
		renderLayout(data());
		expect(document.querySelector('[aria-label="Loading vulnerabilities"]') !== null).toBe(loading);
		expect(document.body.textContent).toContain('Page content');
	}
);

it('shows the update notification when the tenant has a different version', () => {
	renderLayout(data());
	expect(document.body.textContent).not.toContain('New version available');

	flushSync(() => appVersionUpdated.set(true));

	expect(document.body.textContent).toContain('New version available');
});

it.each([200, 500])(
	'only reloads a failed navigation when a different tenant version is detected (status %i)',
	async (status) => {
		renderLayout(data());
		pageState.status = status;
		vi.mocked(checkForUpdate).mockResolvedValue(true);
		for (const [callback] of vi.mocked(afterNavigate).mock.calls) {
			callback({
				type: 'enter',
				from: null,
				to: { params: {}, route: { id: null }, url: pageState.url, scroll: { x: 0, y: 0 } },
				willUnload: false,
				complete: Promise.resolve()
			});
		}
		await Promise.resolve();

		if (status >= 400) {
			expect(reloadForUpdate).toHaveBeenCalledExactlyOnceWith(pageState.url);
		} else {
			expect(reloadForUpdate).not.toHaveBeenCalled();
		}
	}
);

it('starts and stops polling as admin access changes without remounting', async () => {
	const user = viewer('alice', false);
	renderLayout(data({ isAdmin: false }, user.store));

	setHidden(true);
	await vi.advanceTimersByTimeAsync(30_000);
	setHidden(false);
	await vi.advanceTimersByTimeAsync(30_000);
	expect(network).not.toHaveBeenCalled();

	network.mockResolvedValueOnce(status(1));
	user.change('alice', true);
	await vi.advanceTimersByTimeAsync(30_000);
	expect(network).toHaveBeenCalledTimes(1);
	expect(warnings()).toEqual(['/admin', '/admin/reconcilers']);

	user.change('alice', false);
	expect(warnings()).toEqual([]);
	await vi.advanceTimersByTimeAsync(30_000);
	setHidden(true);
	setHidden(false);
	expect(network).toHaveBeenCalledTimes(1);
});

it('skips hidden ticks and restarts the 30-second cadence when returning to stale status', async () => {
	network.mockImplementation(async () => {
		await new Promise((resolve) => setTimeout(resolve, 200));
		return status();
	});
	renderLayout(data());

	setHidden(true);
	await vi.advanceTimersByTimeAsync(59_000);
	expect(network).not.toHaveBeenCalled();
	setHidden(false);
	await vi.advanceTimersByTimeAsync(0);
	expect(network).toHaveBeenCalledTimes(1);
	await vi.advanceTimersByTimeAsync(29_999);
	expect(network).toHaveBeenCalledTimes(1);
	await vi.advanceTimersByTimeAsync(1);
	expect(network).toHaveBeenCalledTimes(2);
	await vi.advanceTimersByTimeAsync(30_000);
	expect(network).toHaveBeenCalledTimes(3);
});

it('does not refresh on return with fresh status or shift the next regular tick', async () => {
	renderLayout(data());

	setHidden(true);
	await vi.advanceTimersByTimeAsync(29_999);
	setHidden(false);
	await vi.advanceTimersByTimeAsync(0);
	expect(network).not.toHaveBeenCalled();
	await vi.advanceTimersByTimeAsync(1);
	expect(network).toHaveBeenCalledTimes(1);
});

it('keeps both warnings after a failed navigation despite warm Houdini cache, then recovers', async () => {
	const warmStore = new AdminReconcilerStatusStore();
	const variables = { first: 25, after: null };
	await warmStore.fetch({
		policy: 'NetworkOnly',
		variables,
		fetch: async () => status()
	});
	expect(await warmStore.fetch({ policy: 'CacheOnly', variables })).toMatchObject({
		source: 'cache',
		data: { reconcilers: { pageInfo: { hasNextPage: false } } }
	});
	const initial = data({ hasErrors: true });
	const current = renderLayout(initial);
	expect(warnings()).toEqual(['/admin', '/admin/reconcilers']);

	vi.mocked(load_UserInfo).mockResolvedValue({ UserInfo: initial.UserInfo });
	const routeFetch = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(Response.json({ errors: [{ message: 'Status unavailable' }] }));
	type LoadEvent = Parameters<typeof load>[0];
	const event: Pick<LoadEvent, 'fetch' | 'parent'> = {
		fetch: routeFetch,
		parent: async () => initial
	};
	const reloaded = await load(event as LoadEvent);
	flushSync(() => current.set({ ...initial, ...reloaded }));
	expect(routeFetch).toHaveBeenCalledTimes(1);
	expect(network).not.toHaveBeenCalled();
	expect(warnings()).toEqual(['/admin', '/admin/reconcilers']);
	expect(document.body.textContent).toContain(initialError);

	await vi.advanceTimersByTimeAsync(30_000);
	expect(warnings()).toEqual([]);
	expect(document.body.textContent).not.toContain(initialError);
});

it('tries immediately on return with no confirmed status', async () => {
	const initial = data();
	initial.reconcilerStatus.confirmed = null;
	renderLayout(initial);
	setHidden(true);
	setHidden(false);
	await vi.advanceTimersByTimeAsync(0);
	expect(network).toHaveBeenCalledTimes(1);
});

it('does not overlap triggers and lets an in-flight round finish while hidden', async () => {
	const first = Promise.withResolvers<Response>();
	network.mockReturnValueOnce(first.promise);
	renderLayout(data());

	await vi.advanceTimersByTimeAsync(30_000);
	setHidden(true);
	setHidden(false);
	await vi.advanceTimersByTimeAsync(30_000);
	expect(network).toHaveBeenCalledTimes(1);
	setHidden(true);
	first.resolve(status(0, true));
	network.mockResolvedValueOnce(status(1, false, 'last'));
	await vi.advanceTimersByTimeAsync(0);
	expect(network).toHaveBeenCalledTimes(2);
	expect(document.body.textContent).not.toContain(refreshError);
	expect(warnings()).toEqual(['/admin', '/admin/reconcilers']);
	setHidden(false);
	await vi.advanceTimersByTimeAsync(0);
	expect(network).toHaveBeenCalledTimes(2);
});

it('keeps both warnings when a later page fails and clears them after a complete refresh', async () => {
	network
		.mockResolvedValueOnce(status(0, true))
		.mockResolvedValueOnce(Response.json({ errors: [{ message: 'Status unavailable' }] }));
	renderLayout(data({ hasErrors: true }));

	await vi.advanceTimersByTimeAsync(30_000);
	expect(document.body.textContent).toContain(refreshError);
	expect(warnings()).toEqual(['/admin', '/admin/reconcilers']);

	await vi.advanceTimersByTimeAsync(30_000);
	expect(document.body.textContent).not.toContain(refreshError);
	expect(warnings()).toEqual([]);
});

it.each(['identity', 'tenant'] as const)('clears retained status when %s changes', (change) => {
	const initial = data({ hasErrors: true });
	const current = renderLayout(initial);
	expect(warnings()).toEqual(['/admin', '/admin/reconcilers']);

	const replacement = data(change === 'identity' ? { id: 'bob' } : { tenantName: 'other' });
	replacement.reconcilerStatus.confirmed = null;
	replacement.reconcilerStatus.error = initialError;
	flushSync(() => current.set(replacement));
	expect(warnings()).toEqual([]);
	expect(document.body.textContent).toContain(initialError);
});

it('does not restore old status after privileges are lost and regained with the same layout data', async () => {
	const user = viewer();
	const pending = Promise.withResolvers<Response>();
	network.mockReturnValueOnce(pending.promise);
	renderLayout(data({ hasErrors: true }, user.store));
	expect(warnings()).toEqual(['/admin', '/admin/reconcilers']);
	await vi.advanceTimersByTimeAsync(30_000);
	user.change('alice', false);
	user.change('alice', true);
	pending.resolve(status(1, true));
	await vi.advanceTimersByTimeAsync(0);
	expect(network).toHaveBeenCalledTimes(1);
	expect(warnings()).toEqual([]);
});

it('keeps the polling guard local to the current identity', async () => {
	const obsolete = Promise.withResolvers<Response>();
	const active = Promise.withResolvers<Response>();
	network
		.mockResolvedValueOnce(status(0, true))
		.mockReturnValueOnce(obsolete.promise)
		.mockReturnValueOnce(active.promise);
	const current = renderLayout(data());
	await vi.advanceTimersByTimeAsync(30_000);
	expect(network).toHaveBeenCalledTimes(2);

	flushSync(() => current.set(data({ id: 'bob' })));
	await vi.advanceTimersByTimeAsync(30_000);
	expect(network).toHaveBeenCalledTimes(3);

	obsolete.resolve(status(1, false, 'last'));
	await vi.advanceTimersByTimeAsync(30_000);
	expect(network).toHaveBeenCalledTimes(3);
	expect(warnings()).toEqual([]);
	expect(document.body.textContent).not.toContain(refreshError);

	active.resolve(status(1));
	await vi.advanceTimersByTimeAsync(0);
	expect(warnings()).toEqual(['/admin', '/admin/reconcilers']);
});

it('keeps newer polling confirmation when an older preload finishes later', async () => {
	const initial = data();
	const current = renderLayout(initial);
	const lastPage = Promise.withResolvers<Response>();
	const routeFetch = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(status(0, true))
		.mockReturnValueOnce(lastPage.promise);
	vi.mocked(load_UserInfo).mockResolvedValue({ UserInfo: initial.UserInfo });
	type LoadEvent = Parameters<typeof load>[0];
	const event: Pick<LoadEvent, 'fetch' | 'parent'> = {
		fetch: routeFetch,
		parent: async () => initial
	};
	const preload = load(event as LoadEvent);
	await vi.advanceTimersByTimeAsync(0);
	expect(routeFetch).toHaveBeenCalledTimes(2);

	network.mockResolvedValueOnce(status(1));
	await vi.advanceTimersByTimeAsync(30_001);
	expect(warnings()).toEqual(['/admin', '/admin/reconcilers']);

	lastPage.resolve(status(0, false, 'last'));
	const preloaded = await preload;
	expect(preloaded.reconcilerStatus.confirmed?.hasErrors).toBe(false);
	flushSync(() => current.set({ ...initial, ...preloaded }));
	expect(warnings()).toEqual(['/admin', '/admin/reconcilers']);
});

it('does not let an obsolete poll replace newer confirmation', async () => {
	const initial = data({ hasErrors: true });
	const current = renderLayout(initial);
	await vi.advanceTimersByTimeAsync(30_000);
	expect(warnings()).toEqual([]);

	const pending = Promise.withResolvers<Response>();
	network.mockReturnValueOnce(pending.promise);
	await vi.advanceTimersByTimeAsync(30_000);
	expect(network).toHaveBeenCalledTimes(2);
	flushSync(() => current.set(data()));
	pending.resolve(status(1, true));
	await vi.advanceTimersByTimeAsync(0);
	expect(network).toHaveBeenCalledTimes(2);
	expect(warnings()).toEqual([]);
});

it('stops polling and pagination after destruction', async () => {
	const pending = Promise.withResolvers<Response>();
	network.mockReturnValueOnce(pending.promise);
	renderLayout(data());
	await vi.advanceTimersByTimeAsync(30_000);
	if (component) await unmount(component);
	component = undefined;
	pending.resolve(status(0, true));
	setHidden(true);
	setHidden(false);
	await vi.advanceTimersByTimeAsync(60_000);
	expect(network).toHaveBeenCalledTimes(1);
});
