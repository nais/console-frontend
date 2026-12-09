import type { ComponentProps } from 'svelte';
import type { AfterNavigate } from '@sveltejs/kit';
import { flushSync, mount, unmount } from 'svelte';
import { readable, writable } from 'svelte/store';
import BackupsPage from '../../../routes/team/[team]/[env]/postgres/[postgres]/(single)/backups/+page.svelte';
import TeamPostgresPage from '../../../routes/team/[team]/postgres/+page.svelte';

const { afterNavigate, checkActionAccess, goto, invalidate, mutate, page } = vi.hoisted(() => ({
	afterNavigate: vi.fn<(callback: (navigation: AfterNavigate) => void) => void>(),
	checkActionAccess: vi.fn(),
	goto: vi.fn(),
	invalidate: vi.fn(),
	mutate: vi.fn(),
	page: {
		data: { tenantName: 'nav' },
		params: { team: 'test', env: 'dev', postgres: 'database' },
		url: new URL('https://console.test/team/test/dev/postgres/database/backups')
	}
}));

vi.mock('$app/navigation', () => ({ afterNavigate, goto, invalidate }));
vi.mock('$app/state', () => ({ page }));
vi.mock('$houdini', () => ({ graphql: () => ({ mutate }) }));
vi.mock('#lib/domain/access/actionAccess.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/domain/access/actionAccess.js')>()),
	checkActionAccess
}));

const backup = {
	id: 'backup-id',
	name: 'snapshot',
	sourcePostgres: 'database',
	phase: 'COMPLETED',
	retentionDays: 30,
	majorVersion: null,
	diskSize: null,
	extensions: [],
	sizeBytes: null,
	createdAt: new Date('2026-11-25T10:47:22Z'),
	expiresAt: null,
	errorMessage: null,
	teamEnvironment: { environment: { name: 'dev' } }
};

const params = page.params;
const pageInfo = { totalCount: 1, hasNextPage: false, hasPreviousPage: false };
const postgresBackups = { nodes: [backup], pageInfo };
const requestedBackup = {
	...backup,
	id: 'requested-backup-id',
	name: 'requested-backup',
	createdAt: new Date('2026-11-25T10:48:22Z')
};
let cleanup: (() => Promise<void>) | undefined;

beforeEach(() => {
	page.params.team = 'test';
	page.params.postgres = 'database';
	page.url = new URL('https://console.test/team/test/dev/postgres/database/backups');
	checkActionAccess.mockResolvedValue(null);
	vi.stubGlobal('matchMedia', () => ({
		matches: false,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	}));
});

afterEach(async () => {
	await cleanup?.();
	cleanup = undefined;
	document.body.replaceChildren();
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	vi.resetAllMocks();
});

function databaseSnapshot(nodes = [backup]) {
	return {
		data: { team: { environment: { postgres: null }, postgresBackups: { nodes, pageInfo } } },
		errors: null,
		fetching: false
	};
}

function mountPage(
	view: 'database' | 'team',
	fetch: ReturnType<typeof vi.fn>,
	databaseStore = readable(databaseSnapshot())
) {
	const permissions = {
		viewerIsMember: true,
		isAdmin: false,
		backupAccess: {
			[backup.id]: { 'postgres.backups.read': null, 'postgres.backups.delete': null }
		}
	};
	if (view === 'database') {
		const component = mount(BackupsPage, {
			target: document.body,
			props: {
				params,
				data: {
					...permissions,
					get teamSlug() {
						return page.params.team;
					},
					PostgresBackups: {
						...databaseStore,
						fetch
					}
				} as unknown as ComponentProps<typeof BackupsPage>['data']
			}
		});
		cleanup = () => unmount(component);
	} else {
		page.url = new URL(`https://console.test/team/${page.params.team}/postgres?view=backups`);
		const component = mount(TeamPostgresPage, {
			target: document.body,
			props: {
				params: { team: params.team },
				data: {
					...permissions,
					get teamSlug() {
						return page.params.team;
					},
					ResourceCreationAccess: readable({ data: null, errors: null }),
					UserInfo: readable({ data: null }),
					TeamPostgres: {
						...readable({
							data: {
								team: {
									environments: [],
									postgreses: {
										edges: [],
										pageInfo: { ...pageInfo, totalCount: 0 },
										facets: { labels: [] }
									},
									postgresBackups
								}
							},
							errors: null,
							fetching: false
						}),
						fetch
					}
				} as unknown as ComponentProps<typeof TeamPostgresPage>['data']
			}
		});
		cleanup = () => unmount(component);
	}
	flushSync();
}

function clickButton(label: string, root: ParentNode = document) {
	const button = [...root.querySelectorAll<HTMLButtonElement>('button')].find(
		(element) => (element.getAttribute('aria-label') ?? element.textContent?.trim()) === label
	);
	expect(button).toBeDefined();
	button?.click();
	flushSync();
}

function openDialog() {
	return document.querySelector<HTMLElement>('[role="dialog"][data-state="open"]');
}

function navigateTo(url: URL) {
	const from = page.url;
	page.url = url;
	for (const [callback] of afterNavigate.mock.calls) {
		callback({ type: 'popstate', from: { url: from }, to: { url: page.url } } as AfterNavigate);
	}
	flushSync();
}

function navigateToTeam(team: string) {
	const url = new URL(page.url.href.replace(`/team/${page.params.team}/`, `/team/${team}/`));
	page.params.team = team;
	navigateTo(url);
}

function navigateToDatabase(database: string) {
	const url = new URL(
		page.url.href.replace(`/postgres/${page.params.postgres}/`, `/postgres/${database}/`)
	);
	page.params.postgres = database;
	navigateTo(url);
}

async function submitAndTryEscape(label: string) {
	await vi.waitFor(() => expect(openDialog()).not.toBeNull());
	const dialog = openDialog()!;
	clickButton(label, dialog);
	dialog.dispatchEvent(
		new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
	);
	flushSync();
	expect(openDialog()).toBe(dialog);
	await vi.waitFor(() => expect(mutate).toHaveBeenCalledOnce());
}

test.each(['fetch', 'pagination'])(
	'keeps creation confirmation visible when %s refresh fails',
	async (refresh) => {
		page.url = new URL(
			`https://console.test/team/test/dev/postgres/database/backups${refresh === 'pagination' ? '?after=cursor' : ''}`
		);
		const result = Promise.withResolvers<unknown>();
		mutate.mockReturnValue(result.promise);
		const fetch = vi.fn().mockRejectedValue(new Error('Network unavailable'));
		goto.mockRejectedValue(new Error('Navigation interrupted'));
		mountPage('database', fetch);

		clickButton('Create backup');
		await submitAndTryEscape('Create backup');
		result.resolve({ data: { createPostgresBackup: { backup: requestedBackup } } });

		await vi.waitFor(() => {
			expect(openDialog()).toBeNull();
			expect(document.body.textContent).toContain('Backup requested-backup was requested.');
			expect(document.body.textContent).toContain('The backup list could not be refreshed.');
		});
		if (refresh === 'pagination') {
			expect(goto).toHaveBeenCalledWith('?', { noScroll: true });
			expect(fetch).not.toHaveBeenCalled();
		} else {
			expect(fetch).toHaveBeenCalledWith({ policy: 'NetworkOnly' });
		}
	}
);

test('polls through a stale creation response and stops once the new backup completes', async () => {
	vi.useFakeTimers();
	vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
	const store = writable(databaseSnapshot());
	const fetch = vi.fn().mockResolvedValue({});
	mutate.mockResolvedValue({ data: { createPostgresBackup: { backup: requestedBackup } } });
	mountPage('database', fetch, store);

	clickButton('Create backup');
	await submitAndTryEscape('Create backup');
	await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));

	await vi.advanceTimersByTimeAsync(5_000);
	expect(fetch).toHaveBeenCalledTimes(2);
	await vi.advanceTimersByTimeAsync(5_000);
	expect(fetch).toHaveBeenCalledTimes(3);
	expect(invalidate).not.toHaveBeenCalled();

	store.set(databaseSnapshot([{ ...requestedBackup, phase: 'CREATING' }]));
	await vi.advanceTimersByTimeAsync(5_000);
	expect(fetch).toHaveBeenCalledTimes(4);
	expect(invalidate).toHaveBeenCalledExactlyOnceWith('console:postgres-backup-access');

	store.set(databaseSnapshot([requestedBackup]));
	await vi.advanceTimersByTimeAsync(10_000);
	expect(fetch).toHaveBeenCalledTimes(4);

	store.set(databaseSnapshot());
	await vi.advanceTimersByTimeAsync(5_000);
	expect(fetch).toHaveBeenCalledTimes(4);
});

test.each(['database', 'team'] as const)(
	'keeps deletion confirmation visible when the %s backup query returns errors',
	async (view) => {
		const result = Promise.withResolvers<unknown>();
		mutate.mockReturnValue(result.promise);
		const fetch = vi.fn().mockResolvedValue({ errors: [{ message: 'Query failed' }] });
		mountPage(view, fetch);

		clickButton('Delete backup snapshot');
		await submitAndTryEscape('Delete backup');
		result.resolve({ data: { deletePostgresBackup: { deletionRequested: true } } });

		await vi.waitFor(() => {
			expect(openDialog()).toBeNull();
			expect(document.body.textContent).toContain('Deletion requested for backup snapshot.');
			expect(document.body.textContent).toContain('The backup list could not be refreshed.');
		});
		expect(document.querySelector('[aria-label="Delete backup snapshot"]')).toBeNull();
	}
);

test.each(['database', 'team'] as const)(
	'clears an unconfirmed %s delete dialog on team navigation and does not reopen it on return',
	async (view) => {
		mountPage(view, vi.fn());
		clickButton('Delete backup snapshot');
		await vi.waitFor(() => expect(openDialog()).not.toBeNull());

		navigateToTeam('other');
		expect(openDialog()).toBeNull();
		navigateToTeam('test');
		expect(openDialog()).toBeNull();
		expect(mutate).not.toHaveBeenCalled();
	}
);

test('a late deletion response does not affect the dialog or list in another team', async () => {
	const result = Promise.withResolvers<unknown>();
	mutate.mockReturnValue(result.promise);
	const fetch = vi.fn();
	mountPage('team', fetch);
	clickButton('Delete backup snapshot');
	await submitAndTryEscape('Delete backup');
	expect(mutate).toHaveBeenCalledWith({
		input: { teamSlug: 'test', environmentName: 'dev', name: 'snapshot' }
	});

	navigateToTeam('other');
	clickButton('Delete backup snapshot');
	await vi.waitFor(() => expect(openDialog()?.textContent).toContain('bucket for other'));
	const dialog = openDialog();
	result.resolve({ data: { deletePostgresBackup: { deletionRequested: true } } });
	await result.promise;
	flushSync();

	expect(openDialog()).toBe(dialog);
	expect(fetch).not.toHaveBeenCalled();
	expect(document.body.textContent).not.toContain('Deletion requested for');
});

test('discards the open creation form on database navigation before submission', async () => {
	mountPage('database', vi.fn());
	clickButton('Create backup');
	await vi.waitFor(() => expect(openDialog()).not.toBeNull());

	navigateToDatabase('other');
	expect(openDialog()).toBeNull();
	expect(mutate).not.toHaveBeenCalled();

	clickButton('Create backup');
	await vi.waitFor(() => expect(openDialog()?.querySelector('input')?.value).toMatch(/^other-/));
});

test('checks the proposed backup name and keeps the form open when creation is denied', async () => {
	const reason = 'Requires postgres.backups.create for this backup.';
	checkActionAccess.mockResolvedValue(reason);
	mountPage('database', vi.fn());
	clickButton('Create backup');
	await vi.waitFor(() => expect(openDialog()).not.toBeNull());
	const dialog = openDialog()!;
	const name = dialog.querySelector('input')!;
	name.value = 'new-snapshot';
	name.dispatchEvent(new Event('input', { bubbles: true }));
	clickButton('Create backup', dialog);

	await vi.waitFor(() => expect(openDialog()?.textContent).toContain(reason));
	expect(checkActionAccess).toHaveBeenCalledExactlyOnceWith(
		{ teamSlug: 'test', environmentName: 'dev', resourceName: 'new-snapshot' },
		'postgres.backups.create',
		'for this backup'
	);
	expect(mutate).not.toHaveBeenCalled();
});

test.each([
	{ data: { createPostgresBackup: { backup: requestedBackup } } },
	{ errors: [{ message: 'Old database request failed' }] }
])('ignores a creation response after moving to another database: %j', async (response) => {
	const result = Promise.withResolvers<unknown>();
	mutate.mockReturnValue(result.promise);
	const fetch = vi.fn();
	mountPage('database', fetch);
	clickButton('Create backup');
	await submitAndTryEscape('Create backup');
	expect(mutate).toHaveBeenCalledWith({
		input: expect.objectContaining({
			teamSlug: 'test',
			environmentName: 'dev',
			sourcePostgres: 'database'
		})
	});

	navigateToDatabase('other');
	clickButton('Create backup');
	await vi.waitFor(() => expect(openDialog()).not.toBeNull());
	const dialog = openDialog();
	result.resolve(response);
	await result.promise;
	flushSync();

	expect(openDialog()).toBe(dialog);
	expect(fetch).not.toHaveBeenCalled();
	expect(document.body.textContent).not.toContain('was requested');
	expect(document.body.textContent).not.toContain('Old database request failed');
});

test('does not show an old refresh failure in the destination database', async () => {
	const refresh = Promise.withResolvers<unknown>();
	const fetch = vi.fn().mockReturnValue(refresh.promise);
	mutate.mockResolvedValue({ data: { createPostgresBackup: { backup: requestedBackup } } });
	mountPage('database', fetch);
	clickButton('Create backup');
	await submitAndTryEscape('Create backup');
	await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
	expect(document.body.textContent).toContain('was requested');

	navigateToDatabase('other');
	refresh.resolve({ errors: [{ message: 'Old refresh failed' }] });
	await refresh.promise;
	flushSync();
	expect(document.body.textContent).not.toContain('was requested');
	expect(document.body.textContent).not.toContain('could not be refreshed');
});

test('clears team backup feedback on team switches but keeps it on same-team filter changes', async () => {
	const fetch = vi.fn().mockResolvedValue({ errors: [{ message: 'Refresh failed' }] });
	mutate.mockResolvedValue({ data: { deletePostgresBackup: { deletionRequested: true } } });
	mountPage('team', fetch);
	clickButton('Delete backup snapshot');
	await submitAndTryEscape('Delete backup');

	await vi.waitFor(() => {
		expect(document.body.textContent).toContain('Deletion requested for backup');
		expect(document.body.textContent).toContain('could not be refreshed');
	});
	const filtered = new URL(page.url);
	filtered.searchParams.set('environments', 'dev');
	navigateTo(filtered);
	expect(document.body.textContent).toContain('Deletion requested for backup');
	expect(document.body.textContent).toContain('could not be refreshed');

	navigateToTeam('other');
	expect(document.body.textContent).not.toContain('Deletion requested for backup');
	expect(document.body.textContent).not.toContain('could not be refreshed');
});

test.each(['other', 'test'])(
	'ignores a delayed deletion refresh after team navigation ending on %s',
	async (team) => {
		const refresh = Promise.withResolvers<unknown>();
		const fetch = vi.fn().mockReturnValue(refresh.promise);
		mutate.mockResolvedValue({ data: { deletePostgresBackup: { deletionRequested: true } } });
		mountPage('team', fetch);
		clickButton('Delete backup snapshot');
		await submitAndTryEscape('Delete backup');
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());

		navigateToTeam('other');
		if (team === 'test') navigateToTeam('test');
		refresh.resolve({ errors: [{ message: 'Refresh failed' }] });
		await refresh.promise;
		flushSync();

		expect(document.body.textContent).not.toContain('Deletion requested for backup');
		expect(document.body.textContent).not.toContain('could not be refreshed');
	}
);
