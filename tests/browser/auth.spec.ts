import { test as base, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const origin = 'http://127.0.0.1:4176';
const test = base.extend<{
	auth: {
		session: (value: string) => Promise<void>;
		operations: () => Promise<string[]>;
	};
}>({
	auth: async ({ context, request }, use) => {
		const id = randomUUID();
		await context.addCookies([{ name: 'auth-test-id', value: id, url: origin }]);
		await use({
			session: async (value) => {
				await context.addCookies([{ name: 'session', value, url: origin }]);
			},
			operations: async () => {
				const response = await request.get(`${origin}/_test/requests?id=${id}`);
				expect(response.ok()).toBe(true);
				return response.json();
			}
		});
	}
});

test('SvelteKit logs SSR and data errors once without changing their responses', () => {
	const output = execFileSync(
		process.execPath,
		[fileURLToPath(new URL('./server-errors.mjs', import.meta.url))],
		{ encoding: 'utf8', env: { ...process.env, LOG_LEVEL: 'info', VITE_SCHEMA_ENDPOINT: '' } }
	);
	const entries = output
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line));
	expect(entries).toHaveLength(2);
	for (const entry of entries) {
		expect(entry).toMatchObject({
			event: 'unexpected_server_error',
			routeId: '/login',
			method: 'GET',
			status: 500,
			timeToErrorMs: expect.any(Number)
		});
		expect(entry.timeToErrorMs).toBeGreaterThan(1_000);
	}
	expect(output).not.toMatch(/synthetic-private|LEGACY_DEPLOY_DISABLED|\bstack\b/);
});

async function navigationLink(page: Page, destination: string, preload = false) {
	await page.evaluate(
		({ href, preload }) => {
			document.querySelector('#auth-navigation')?.remove();
			const link = document.createElement('a');
			link.id = 'auth-navigation';
			link.href = href;
			link.textContent = 'Authentication test navigation';
			link.dataset.sveltekitPreloadData = preload ? 'hover' : 'off';
			document.body.append(link);
		},
		{ href: destination, preload }
	);
	return page.locator('#auth-navigation');
}

async function hydrated(page: Page, teamSwitcherName = 'Select team') {
	const switcher = page.getByRole('button', { name: teamSwitcherName, exact: true });
	await expect(async () => {
		await switcher.click({ timeout: 1000 });
		await expect(switcher).toHaveAttribute('aria-expanded', 'true', { timeout: 500 });
	}).toPass();
	await page.keyboard.press('Escape');
}

test('team membership activity links the affected team in tenant activity but not in team activity', async ({
	page,
	auth
}) => {
	await auth.session('valid');
	const filter = new URLSearchParams({
		activityTypes: 'TEAM_MEMBER_ADDED,TEAM_MEMBER_REMOVED,TEAM_MEMBER_SET_ROLE',
		from: '2025-12-31T23:00:00.000Z',
		to: '2026-01-30T22:59:59.000Z'
	});
	await page.goto(`/activity-log?${filter}`);

	for (const [message, team] of [
		['added to team', 'team-alpha'],
		['was removed from team', 'team-beta'],
		['was set to member in team', 'team-gamma']
	]) {
		await expect(
			page
				.getByText(`member@example.com ${message} ${team}`)
				.getByRole('link', { name: team, exact: true })
		).toHaveAttribute('href', `/team/${team}`);
	}

	await page.goto('/team/team-alpha/activity-log?activityTypes=TEAM_MEMBER_ADDED');
	const entry = page.getByText('member@example.com added to team');
	await expect(entry).toBeVisible();
	await expect(entry.getByRole('link', { name: 'team-alpha', exact: true })).toHaveCount(0);
});

test('adding a member supports keyboard suggestions and native submission of an unlisted address', async ({
	page,
	auth
}) => {
	await page.setViewportSize({ width: 375, height: 740 });
	await auth.session('valid-admin');
	const team = { __typename: 'Team', id: 'test', slug: 'test' };
	const user = {
		__typename: 'User',
		id: 'new-member',
		email: 'new@example.com',
		name: 'New Member'
	};
	const suggested = {
		__typename: 'User',
		id: 'visible-member',
		email: `${'long'.repeat(14)}@example.com`,
		name: `Visible Example ${'long'.repeat(24)}`
	};
	const suggestions = [
		suggested,
		...Array.from({ length: 9 }, (_, i) => ({
			...suggested,
			id: `visible-member-${i}`,
			email: `visible${i}@example.com`,
			name: `Visible Result ${i}`
		}))
	];
	const member = { __typename: 'TeamMember', user, role: 'MEMBER' };
	const writes: unknown[] = [];
	await page.route('**/graphql', async (route) => {
		const payload = route.request().postDataJSON();
		switch (payload?.operationName) {
			case 'AddMemberSuggestions':
				return route.fulfill({
					json: {
						data: {
							users: {
								__typename: 'UserConnection',
								edges: suggestions.map((node) => ({ __typename: 'UserEdge', node }))
							}
						}
					}
				});
			case 'AddMemberUser':
				return route.fulfill({ json: { data: { user: { ...user, source: 'TENANT' } } } });
			case 'CreateMemberMutation':
				writes.push(payload.variables.input);
				return route.fulfill({
					json: { data: { addTeamMember: { member: { ...member, team } } } }
				});
			default:
				return route.fallback();
		}
	});

	await page.goto('/team/test/members');
	await hydrated(page, 'test');
	await page.getByRole('button', { name: 'Add member' }).click();
	const dialog = page.getByRole('dialog', { name: 'Add Member to test' });
	const add = dialog.getByRole('button', { name: 'Add member' });
	const email = dialog.getByLabel('Email', { exact: true });
	await email.evaluate((input) => {
		let attempts = 0;
		input.addEventListener('invalid', () => input.setAttribute('data-invalid', String(++attempts)));
	});
	await email.fill('ab');
	await add.click();
	await expect(email).toHaveAttribute('data-invalid', '1');
	await email.press('Enter');
	await expect(email).toHaveAttribute('data-invalid', '2');

	const dialogHeight = () => dialog.evaluate((element) => element.getBoundingClientRect().height);
	const initialHeight = await dialogHeight();
	await email.fill('Visible');
	const suggestion = dialog.getByRole('button', { name: /Visible Example/ });
	await expect(suggestion).toBeInViewport();
	expect(Math.abs((await dialogHeight()) - initialHeight)).toBeLessThan(1);
	const list = dialog.getByRole('list', { name: 'User suggestions' });
	const overlay = dialog.getByRole('group', { name: 'Directory search' });
	expect(await overlay.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(
		true
	);
	expect(await suggestion.evaluate((button) => button.scrollWidth <= button.clientWidth)).toBe(
		true
	);
	expect(
		await dialog.evaluate(
			(element) =>
				element.scrollWidth <= element.clientWidth &&
				document.documentElement.scrollWidth <= document.documentElement.clientWidth
		)
	).toBe(true);
	await email.press('Tab');
	await expect(suggestion).toBeFocused();
	await suggestion.press('Enter');
	await expect(email).toHaveValue(suggested.email);
	await expect(email).toBeFocused();
	await expect(list).toHaveCount(0);

	await email.fill('Visible again');
	await expect(suggestion).toBeVisible();
	await suggestion.press('Escape');
	await expect(list).toHaveCount(0);
	await expect(email).toBeFocused();
	await email.press('Tab');
	await expect(dialog.getByLabel('Role')).toBeFocused();

	await email.fill(user.email);
	await email.press('Enter');

	await expect(dialog).toBeHidden();
	expect(writes).toEqual([{ role: 'MEMBER', teamSlug: team.slug, userEmail: user.email }]);
});

test('revealed secret values keep line breaks when viewed, copied and edited', async ({
	page,
	context,
	auth
}) => {
	const value = ['BEGIN SAMPLE', 'a'.repeat(64), '  indented', '', 'next', 'END SAMPLE'].join('\n');
	const longValue = Array.from({ length: 25 }, (_, index) => `Line ${index + 1}`).join('\n');
	await auth.session('valid');
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.route('**/graphql', async (route) => {
		if (route.request().postDataJSON()?.operationName !== 'RevealSecretValues') {
			await route.fallback();
			return;
		}
		await route.fulfill({
			json: {
				data: {
					viewSecretValues: {
						values: [
							{ name: 'sample', value, encoding: 'PLAIN_TEXT' },
							{ name: 'long', value: longValue, encoding: 'PLAIN_TEXT' }
						]
					}
				}
			}
		});
	});
	await page.goto('/team/test/dev-gcp/secret/test-secret');

	const row = page.getByRole('row').filter({ hasText: 'sample' });
	await expect(row.getByText('BEGIN SAMPLE')).toHaveCount(0);
	await expect(async () => {
		await page.getByRole('button', { name: 'View values' }).click({ timeout: 1000 });
		await expect(page.getByRole('dialog')).toBeVisible({ timeout: 500 });
	}).toPass();
	await page
		.getByRole('textbox', { name: 'Why do you need to view this secret?' })
		.fill('Browser test');
	await page.getByRole('button', { name: 'Confirm and view secrets' }).click();
	const displayed = row.locator('code');
	await expect.poll(() => displayed.innerText()).toBe(value);
	await row.getByRole('button', { name: 'Copy to clipboard' }).click();
	expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(value);

	await row.getByRole('button', { name: 'Edit secret value' }).click();
	const editor = page.getByRole('textbox', { name: 'Value', exact: true });
	await expect(editor).toHaveValue(value);
	const scrolls = () => editor.evaluate((element) => element.scrollHeight > element.clientHeight);
	expect(await scrolls()).toBe(false);
	await editor.fill(longValue);
	expect(await scrolls()).toBe(true);
	await page.getByRole('button', { name: 'Cancel', exact: true }).click();

	await page.setViewportSize({ width: 390, height: 640 });
	const table = page.getByRole('region', { name: 'Secret key-value pairs' });
	expect(await table.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
	await page
		.getByRole('row')
		.filter({ hasText: 'long' })
		.getByRole('button', { name: 'Edit secret value' })
		.click();
	await expect(editor).toHaveValue(longValue);
	expect(await scrolls()).toBe(true);
	await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeInViewport();
});

test('admin filters compose during navigation, preserve history and clear with zero results', async ({
	page,
	auth
}) => {
	await auth.session('valid-admin');
	await page.goto('/admin?keep=1');
	await hydrated(page);

	const nais = page.getByRole('checkbox', { name: /^Nais/ });
	const tenant = page.getByRole('checkbox', { name: /^Tenant/ });
	const admins = page.getByRole('radio', { name: /^Admins/ });
	const nonAdmins = page.getByRole('radio', { name: /^Non-admins/ });
	const all = page.getByRole('radio', { name: 'All users' });
	await expect(all).toBeChecked();
	const sourceCount = page
		.getByText('Source', { exact: true })
		.locator('..')
		.getByText('23', { exact: true });
	const adminCount = page
		.getByRole('group', { name: 'Admin access' })
		.getByText('21', { exact: true });
	const rightEdge = (locator: typeof sourceCount) =>
		locator.evaluate((element) => element.getBoundingClientRect().right);
	expect(await rightEdge(adminCount)).toBeCloseTo(await rightEdge(sourceCount), 0);

	const firstRequest = page.waitForRequest('**/admin/__data.json?*source=NAIS&*');
	let release = () => {};
	const hold = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/admin/__data.json?*source=NAIS&*', async (route) => {
		await hold;
		await route.continue();
	});
	try {
		await nais.check();
		await firstRequest;
		expect(page.url()).toBe(`${origin}/admin?keep=1`);
		await expect(page.getByRole('button', { name: 'Next page' })).toBeDisabled();
		await tenant.check();
		await expect(page).toHaveURL(/keep=1&source=NAIS%2CTENANT$/);
	} finally {
		release();
	}
	await expect(nais).toBeChecked();
	await expect(tenant).toBeChecked();
	await admins.check();
	await expect(page).toHaveURL(/isAdmin=true$/);
	await nonAdmins.check();
	await expect(page).toHaveURL(/isAdmin=false$/);
	await page.goBack();
	await expect(admins).toBeChecked();
	await page.goForward();
	await expect(nonAdmins).toBeChecked();
	await tenant.uncheck();
	await expect(page.getByText('No users found.')).toBeVisible();
	await expect(nais).toBeChecked();
	await expect(nonAdmins).toHaveAccessibleName('Non-admins 0');
	await all.check();
	await expect(page).toHaveURL(/keep=1&source=NAIS$/);
	const search = page.getByRole('textbox', { name: 'Filter users by name or email' });
	await search.fill('Ordinary');
	await search.press('Enter');
	await expect(page).toHaveURL(/keep=1&source=NAIS&query=Ordinary$/);
	await tenant.check();
	await expect(page.getByRole('row', { name: /Ordinary user/ })).toBeVisible();
	await page.getByRole('button', { name: 'Clear search' }).click();
	await expect(page).toHaveURL(/keep=1&source=NAIS%2CTENANT$/);
});

test('admin mutations preserve an unfiltered page and refresh both facets', async ({
	page,
	auth
}) => {
	await auth.session('valid-admin');
	await page.goto('/admin?after=20&keep=1');
	await hydrated(page);

	const row = page.getByRole('row', { name: /Ordinary user/ });
	const dialog = page.getByRole('dialog');
	const admins = page.getByRole('radio', { name: /^Admins/ });
	const nonAdmins = page.getByRole('radio', { name: /^Non-admins/ });
	await expect(admins).toHaveAccessibleName('Admins 21');
	await row.getByRole('button', { name: /Grant admin access/ }).click();
	await expect(dialog.getByText(/global administrator privileges for/)).toBeVisible();
	const before = (await auth.operations()).filter((name) => name === 'AdminUsers').length;
	await dialog.getByRole('button', { name: 'Grant global admin access' }).click();
	await expect(dialog).toBeHidden();
	await expect(row.getByRole('button', { name: /Revoke admin access/ })).toBeVisible();
	await expect(admins).toHaveAccessibleName('Admins 22');
	await expect(nonAdmins).toHaveAccessibleName('Non-admins 1');
	await expect(page).toHaveURL(/after=20&keep=1$/);
	expect((await auth.operations()).filter((name) => name === 'AdminUsers')).toHaveLength(
		before + 1
	);

	await row.getByRole('button', { name: /Revoke admin access/ }).click();
	await dialog.getByRole('button', { name: 'Revoke global admin access' }).click();
	await expect(nonAdmins).toHaveAccessibleName('Non-admins 2');
	await expect(page).toHaveURL(/after=20&keep=1$/);
});

test('admin mutation failures remain in the dialog and cannot be double submitted', async ({
	page,
	auth
}) => {
	await auth.session('valid-admin');
	await page.goto('/admin?isAdmin=false&query=Failed');
	await hydrated(page);

	await page.getByRole('button', { name: /Grant admin access/ }).click();
	const dialog = page.getByRole('dialog');
	await dialog.getByRole('button', { name: 'Grant global admin access' }).evaluate((button) => {
		if (!(button instanceof HTMLButtonElement)) throw new Error('Expected a submit button');
		button.click();
		button.click();
	});
	await expect(dialog.getByText('Directory change was rejected.')).toBeVisible();
	await expect(dialog.getByRole('button', { name: 'Grant global admin access' })).toBeEnabled();
	expect((await auth.operations()).filter((name) => name === 'AdminGrantUserAdmin')).toHaveLength(
		1
	);
	await expect(page).toHaveURL(/isAdmin=false&query=Failed$/);
});

test('admin mutations reset an explicit filter, including a singleton later page', async ({
	page,
	auth
}) => {
	await auth.session('valid-admin');
	await page.goto('/admin?isAdmin=true&source=TENANT&keep=1');
	await hydrated(page);
	await page.getByRole('button', { name: 'Next page' }).click();
	await expect(page).toHaveURL(/after=20$/);
	const dialog = page.getByRole('dialog');
	const lastAdmin = page.getByRole('row', { name: /Admin 20/ });
	const ordinary = page.getByRole('row', { name: /Ordinary user/ });
	await expect(page.getByRole('row')).toHaveCount(2);
	await lastAdmin.getByRole('button', { name: /Revoke admin access/ }).click();
	await expect(dialog.getByText(/remove your own global administrator privileges/)).toHaveCount(0);
	await dialog.getByRole('button', { name: 'Revoke global admin access' }).click();
	await expect(page).toHaveURL(/isAdmin=true&source=TENANT&keep=1$/);
	await expect(page.getByRole('radio', { name: 'Admins 20' })).toBeChecked();

	await page.getByRole('radio', { name: /^Non-admins/ }).check();
	await expect(ordinary).toBeVisible();
	const before = (await auth.operations()).filter((name) => name === 'AdminUsers').length;
	await ordinary.getByRole('button', { name: /Grant admin access/ }).click();
	await dialog.getByRole('button', { name: 'Grant global admin access' }).click();
	await expect(ordinary).toHaveCount(0);
	await expect(page).toHaveURL(/isAdmin=false&source=TENANT&keep=1$/);
	expect((await auth.operations()).filter((name) => name === 'AdminUsers')).toHaveLength(
		before + 1
	);
});

test('self-revocation warns the viewer and returns to an accessible page', async ({
	page,
	auth
}) => {
	await auth.session('valid-admin');
	await page.goto('/admin?query=Current');
	await hydrated(page);

	await page.getByRole('button', { name: /Revoke admin access/ }).click();
	const dialog = page.getByRole('dialog');
	await expect(dialog.getByText(/remove your own global administrator privileges/)).toBeVisible();
	await dialog.getByRole('button', { name: 'Revoke global admin access' }).click();
	await expect(page).toHaveURL(`${origin}/`);
	await expect(page.getByRole('navigation', { name: 'Admin navigation' })).toHaveCount(0);
});

test('cookieless root access redirects before any page query', async ({ request }) => {
	const response = await request.get('/', { maxRedirects: 0 });
	expect(response.status()).toBe(303);
	expect(response.headers()['location']).toBe('/login?returnTo=%2F');
	expect(response.headers()['cache-control']).toBe('private, no-store');
});

test('public routes and unknown URLs do not look up invalid sessions', async ({
	page,
	auth,
	context
}) => {
	await auth.session('invalid');
	for (const [path, status] of [
		['/login', 200],
		['/isAlive', 200],
		['/isReady', 200],
		['/unknown-auth-test-route', 404]
	] as const) {
		const response = await context.request.get(path, { maxRedirects: 0 });
		expect(response.status(), path).toBe(status);
	}
	await page.goto('/unknown-auth-test-route');
	await expect(page.getByText('Not Found', { exact: true })).toBeVisible();
	expect(await auth.operations()).toEqual([]);
});

test('login preserves a deep link, query and fragment without protected queries', async ({
	page,
	auth
}) => {
	await auth.session('expired');
	await page.goto('/activity-log?myTeams=true#events');
	await expect(page.getByRole('link', { name: 'Log in to Nais Console' })).toHaveAttribute(
		'href',
		`/oauth2/login?redirect_uri=${encodeURIComponent('/activity-log?myTeams=true#events')}`
	);
	expect(await auth.operations()).toEqual(['ConsoleViewer']);
	await page.getByRole('link', { name: 'Log in to Nais Console' }).click();
	await expect(page).toHaveURL(`${origin}/activity-log?myTeams=true#events`);
	await expect(page.getByText('No activity log entries found')).toBeVisible();
});

test('protected API requests return 401 JSON, not login HTML', async ({ auth, context }) => {
	await auth.session('invalid');
	for (const method of ['GET', 'POST']) {
		const response = await context.request.fetch('/api/theme', { method, maxRedirects: 0 });
		expect(response.status()).toBe(401);
		expect(response.headers()['cache-control']).toBe('private, no-store');
		expect(await response.json()).toEqual({ message: 'Unauthorized' });
	}
	expect(await auth.operations()).toEqual(['ConsoleViewer', 'ConsoleViewer']);
});

test('the public login loader rejects external return destinations', async ({ page, auth }) => {
	for (const returnTo of ['//external.example/', '/\\external.example/', '/oauth2/login']) {
		await page.goto(`/login?${new URLSearchParams({ returnTo })}`);
		await expect(page.getByRole('link', { name: 'Log in to Nais Console' })).toHaveAttribute(
			'href',
			'/oauth2/login?redirect_uri=%2F'
		);
	}
	expect(await auth.operations()).toEqual([]);
});

test('concurrent SSR requests keep different user identities isolated', async ({
	browser,
	context,
	auth
}) => {
	await auth.session('valid');
	const other = await browser.newContext({ baseURL: origin });
	try {
		await other.addCookies([{ name: 'session', value: 'valid-other', url: origin }]);
		const responses = await Promise.all([context.request.get('/'), other.request.get('/')]);
		for (const response of responses) {
			expect(response.status()).toBe(200);
			expect(response.headers()['cache-control']).toBe('private, no-store');
		}
		const [firstHtml, otherHtml] = await Promise.all(responses.map((response) => response.text()));
		expect(firstHtml).toContain('auth-test-user');
		expect(firstHtml).not.toContain('other-auth-test-user');
		expect(otherHtml).toContain('other-auth-test-user');
		expect(otherHtml).not.toContain('"Authentication Test User"');
	} finally {
		await other.close();
	}
});

test('authenticated SSR is reused during hydration and pathname navigation is verified', async ({
	page,
	auth
}) => {
	await auth.session('valid');
	const response = await page.goto('/');
	expect(response?.status()).toBe(200);
	expect(response?.headers()['cache-control']).toBe('private, no-store');
	await hydrated(page);
	const initial = await auth.operations();
	expect(initial.filter((name) => name === 'ConsoleViewer')).toHaveLength(1);
	expect(initial.filter((name) => name === 'UserInfo')).toHaveLength(1);
	expect(initial.filter((name) => name === 'UserTeams')).toHaveLength(1);
	await page.evaluate(() => (document.documentElement.dataset.authNavigation = 'mounted'));
	const link = await navigationLink(page, '/activity-log');
	await link.click();
	await expect(page.getByText('No activity log entries found')).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.dataset.authNavigation)).toBe(
		'mounted'
	);
	const operations = await auth.operations();
	expect(operations.filter((name) => name === 'ConsoleViewer')).toHaveLength(2);
	expect(operations.filter((name) => name === 'UserInfo')).toHaveLength(2);
	expect(operations.filter((name) => name === 'TenantActivityLog')).toHaveLength(1);
});

test('reconciler logs reload the document after losing pagination cursors', async ({
	page,
	auth
}) => {
	await auth.session('valid-admin');
	const id = 'reconciler-recovery';
	const destination = `/admin/reconcilerLogs/${id}?keep=1`;
	const pagingRequests: unknown[] = [];
	page.on('request', (request) => {
		if (request.method() !== 'POST' || new URL(request.url()).pathname !== '/graphql') return;
		const payload: { operationName?: string; variables?: unknown } | null = request.postDataJSON();
		if (payload?.operationName === 'ReconcilerLogs') pagingRequests.push(payload.variables);
	});

	await page.goto(`${destination}#logs`);
	await hydrated(page);
	const firstLog = page.getByText('Reconciler log 1', { exact: true });
	const nextLog = page.getByText('Reconciler log 21', { exact: true });
	const next = page.getByRole('button', { name: 'Next page' });
	await expect(firstLog).toBeVisible();
	await next.click();
	await expect(nextLog).toBeVisible();
	await next.click();

	const alert = page
		.getByRole('alert')
		.filter({ hasText: 'Could not load the requested reconciler logs.' });
	const recover = alert.getByRole('link', { name: 'Load first page' });
	await expect(recover).toHaveAttribute('href', destination);
	await Promise.all([
		page.waitForRequest(
			(request) => request.isNavigationRequest() && request.url() === `${origin}${destination}`
		),
		recover.click()
	]);
	await hydrated(page);
	await expect(firstLog).toBeVisible();
	await expect(alert).toHaveCount(0);

	await next.click();
	await expect(nextLog).toBeVisible();
	await page.getByRole('button', { name: 'Previous page' }).click();
	await expect(firstLog).toBeVisible();
	expect(pagingRequests).toEqual(
		['20', '40', '20', null].map((after) => ({ id, first: 20, after, before: null, last: null }))
	);
	expect((await auth.operations()).filter((name) => name === 'ReconcilerLogs')).toHaveLength(6);
});

test('service account roles render on the server and update across edits and navigation', async ({
	page,
	auth
}) => {
	await auth.session('valid-admin');
	const base = '/admin/service_accounts';
	const response = await page.goto(`${base}/alpha`);
	expect(response?.status()).toBe(200);
	expect(await response?.text()).toMatch(/<dt\b[^>]*>auditor<\/dt>/);
	await hydrated(page);

	const roles = page.getByRole('region', { name: 'Assigned Roles' });
	await expect(roles.getByText('Inspect audit logs')).toBeVisible();
	const openEditor = async () => {
		await page.getByRole('button', { name: 'Actions' }).click();
		await page.getByRole('menuitem', { name: 'Edit roles' }).click();
	};
	const dialog = page.getByRole('dialog', { name: 'Edit roles' });
	const publisher = dialog.getByRole('checkbox', { name: 'publisher' });
	await openEditor();
	await expect(dialog.getByRole('checkbox', { name: 'auditor' })).toBeChecked();
	await publisher.click();
	await expect(publisher).toBeChecked();
	await dialog.getByRole('button', { name: 'Done' }).click();
	await expect(roles.locator('dt')).toHaveText(['auditor', 'publisher']);

	await openEditor();
	await expect(publisher).toBeChecked();
	await publisher.click();
	await expect(publisher).not.toBeChecked();
	await dialog.getByRole('button', { name: 'Done' }).click();
	await expect(roles.locator('dt')).toHaveText(['auditor']);

	await page.evaluate(() => (document.documentElement.dataset.authNavigation = 'mounted'));
	await (await navigationLink(page, `${base}/beta`)).click();
	await expect(roles.locator('dt')).toHaveText(['publisher']);
	await expect(roles.getByText('Publish artifacts')).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.dataset.authNavigation)).toBe(
		'mounted'
	);
	expect((await auth.operations()).filter((name) => name.includes('ServiceAccount'))).toEqual([
		'AdminServiceAccountDetail',
		'AssignRoleToServiceAccount',
		'RevokeRoleFromServiceAccount',
		'AdminServiceAccountDetail'
	]);
});

test('expired sessions stop native preloads before universal GraphQL loaders', async ({
	page,
	auth
}) => {
	await auth.session('valid');
	await page.goto('/');
	await hydrated(page);
	const before = (await auth.operations()).length;
	await auth.session('expired');
	const link = await navigationLink(page, '/activity-log?myTeams=true', true);
	const preload = page.waitForResponse((response) =>
		response.url().includes('/activity-log/__data.json')
	);
	await link.hover();
	const response = await preload;
	expect(await response.json()).toEqual({
		type: 'redirect',
		location: '/login?returnTo=%2Factivity-log%3FmyTeams%3Dtrue'
	});
	expect(response.headers()['cache-control']).toBe('private, no-store');
	expect((await auth.operations()).slice(before)).toEqual(['ConsoleViewer']);
	await link.click();
	await expect(page.getByRole('link', { name: 'Log in to Nais Console' })).toBeVisible();
	expect(new URL(page.url()).searchParams.get('returnTo')).toBe('/activity-log?myTeams=true');
	expect((await auth.operations()).slice(before).every((name) => name === 'ConsoleViewer')).toBe(
		true
	);
});

test('query-only navigation verifies an expired session before reloading page queries', async ({
	page,
	auth
}) => {
	await auth.session('valid');
	await page.goto('/activity-log');
	await hydrated(page);
	const before = (await auth.operations()).length;
	await auth.session('invalid');
	const link = await navigationLink(page, '/activity-log?myTeams=true');
	await link.click();
	await expect(page.getByRole('link', { name: 'Log in to Nais Console' })).toBeVisible();
	expect((await auth.operations()).slice(before)).toEqual(['ConsoleViewer']);
});

test('upstream failures return 503 without protected SSR queries or login redirects', async ({
	auth,
	context
}) => {
	await auth.session('unavailable');
	const response = await context.request.get('/activity-log', { maxRedirects: 0 });
	expect(response.status()).toBe(503);
	expect(response.headers()['location']).toBeUndefined();
	expect(response.headers()['cache-control']).toBe('private, no-store');
	expect(await response.text()).toContain('Unable to verify the session.');
	expect(await auth.operations()).toEqual(['ConsoleViewer']);
});

test('upstream failures during navigation do not start universal page queries', async ({
	page,
	auth
}) => {
	await auth.session('valid');
	await page.goto('/');
	await hydrated(page);
	const before = (await auth.operations()).length;
	await auth.session('unavailable');
	const link = await navigationLink(page, '/activity-log');
	const data = page.waitForResponse((response) =>
		response.url().includes('/activity-log/__data.json')
	);
	await link.click();
	expect((await data).status()).toBe(503);
	await expect(page.getByText('Unable to verify the session. Try again shortly.')).toBeVisible();
	expect(new URL(page.url()).pathname).not.toBe('/login');
	const operations = (await auth.operations()).slice(before);
	expect(operations.length).toBeGreaterThan(0);
	expect(operations.every((name) => name === 'ConsoleViewer')).toBe(true);
});
