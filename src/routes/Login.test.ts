import { render } from 'svelte/server';
import { vi } from 'vitest';
import { loginReturnPath } from '#lib/loginReturn.js';
import Login from './Login.svelte';

const { page } = vi.hoisted(() => ({
	page: {
		data: { holidaySeason: false, holidayThemeDisabled: false },
		url: new URL('http://localhost/')
	}
}));

vi.mock('$app/state', () => ({ page }));
vi.mock('$app/env', () => ({ browser: false, dev: false }));
vi.mock('./Naisdevice.svelte', () => ({ isNaisdevice: () => false }));

test.each([false, true])('decorates login only during the holiday season (%s)', async (holiday) => {
	page.data.holidaySeason = holiday;
	const { body } = await render(Login, { props: { userAgent: 'test-browser', returnTo: '/' } });

	expect(body.includes('holiday-lights')).toBe(holiday);
	expect(body.includes('holiday-snow')).toBe(holiday);
	expect(body.includes('Pause holiday animations')).toBe(holiday);
	expect(body.includes('href="/santa-hat.svg"')).toBe(holiday);
	expect(body).toContain('Log in to Nais Console');
	expect(body).toContain('href="/oauth2/login?redirect_uri=%2F"');
});

test('lets users enable the Christmas theme again from the undecorated login page', async () => {
	page.data.holidaySeason = true;
	page.data.holidayThemeDisabled = true;
	try {
		const { body } = await render(Login, { props: { userAgent: 'test-browser', returnTo: '/' } });

		expect(body).toContain('Enable Christmas theme');
		expect(body).not.toContain('holiday-lights');
		expect(body).not.toContain('href="/santa-hat.svg"');
	} finally {
		page.data.holidayThemeDisabled = false;
	}
});

test('links OAuth back to the requested Console page and shows its login error', async () => {
	const returnTo = '/team/nais?error=unknown-user#jobs';
	const { body } = await render(Login, { props: { userAgent: 'test-browser', returnTo } });

	expect(body).toContain('Error during login: Unknown user.');
	expect(body).toContain(`href="/oauth2/login?redirect_uri=${encodeURIComponent(returnTo)}"`);
});

test.each([
	'https://external.example/',
	'//external.example/',
	'/\\',
	'/\\external.example/',
	'/%2fexternal.example/',
	'/%5cexternal.example/',
	'/login',
	'/oauth2',
	'/oauth2/login?redirect_uri=//external.example',
	'/team/../login',
	'/\n/external.example'
])('uses the home page instead of an unsafe OAuth return destination (%s)', (value) => {
	expect(loginReturnPath(value, 'https://console.example.com')).toBe('/');
});

test.each(['/team/nais?tab=apps#jobs', '/?filter=a%26b', '/team/nais/applications?after=abc'])(
	'preserves a safe login destination (%s)',
	(value) => {
		expect(loginReturnPath(value, 'https://console.example.com')).toBe(value);
	}
);
