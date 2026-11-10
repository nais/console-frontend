import { render } from 'svelte/server';
import { vi } from 'vitest';
import Login from './Login.svelte';

const { page } = vi.hoisted(() => ({
	page: {
		data: { holidaySeason: false },
		url: new URL('http://localhost/')
	}
}));

vi.mock('$app/state', () => ({ page }));
vi.mock('$app/env', () => ({ browser: false, dev: false }));
vi.mock('./Naisdevice.svelte', () => ({ isNaisdevice: () => false }));

test.each([false, true])('decorates login only during the holiday season (%s)', async (holiday) => {
	page.data.holidaySeason = holiday;
	const { body } = await render(Login, { props: { userAgent: 'test-browser' } });

	expect(body.includes('holiday-lights')).toBe(holiday);
	expect(body.includes('holiday-snow')).toBe(holiday);
	expect(body.includes('Pause holiday animations')).toBe(holiday);
	expect(body.includes('href="/santa-hat.svg"')).toBe(holiday);
	expect(body).toContain('Log in to Nais Console');
	expect(body).toContain('href="/oauth2/login?redirect_uri=%2F"');
});
