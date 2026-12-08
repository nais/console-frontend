import { randomUUID } from 'node:crypto';
import { expect, test as base, type Page } from '@playwright/test';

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

async function hydrated(page: Page) {
	const switcher = page.getByRole('button', { name: 'Select team', exact: true });
	await expect(async () => {
		await switcher.click({ timeout: 1000 });
		await expect(switcher).toHaveAttribute('aria-expanded', 'true', { timeout: 500 });
	}).toPass();
	await page.keyboard.press('Escape');
}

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
