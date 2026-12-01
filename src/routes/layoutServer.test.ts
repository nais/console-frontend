import { vi } from 'vitest';
import { load } from './+layout.server.js';

const config = vi.hoisted(() => ({ value: '', v0s: '' }));
const environment = vi.hoisted(() => ({ dev: false }));

vi.mock('$app/env', () => environment);
vi.mock('$app/env/private', () => ({
	get LEGACY_DEPLOY_DISABLED() {
		return config.value;
	},
	get V0S_VULNERABILITIES_ENABLED() {
		return config.v0s;
	}
}));

const event: Pick<Parameters<typeof load>[0], 'cookies' | 'locals' | 'request' | 'url'> = {
	cookies: {
		get: () => 'dark',
		getAll: () => [],
		set: vi.fn(),
		delete: vi.fn(),
		serialize: vi.fn()
	},
	locals: { tenantName: 'test', githubOrganization: 'nais' },
	request: new Request('http://localhost/', { headers: { 'user-agent': 'test-browser' } }),
	url: new URL('http://localhost/')
};

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-11-10T12:00:00Z'));
	config.value = '';
	config.v0s = '';
	environment.dev = false;
	event.url = new URL('http://localhost/');
});
afterEach(() => vi.useRealTimers());

test.each([
	['', false],
	['false', false],
	['true', true]
])('exposes %s as the boolean %s', async (value, expected) => {
	config.value = value;
	expect((await load(event as Parameters<typeof load>[0])).legacyDeployDisabled).toBe(expected);
});

test.each(['TRUE', '1', 'invalid'])(
	'rejects invalid legacy deploy configuration: %s',
	async (value) => {
		config.value = value;
		await expect(load(event as Parameters<typeof load>[0])).rejects.toThrow(
			'LEGACY_DEPLOY_DISABLED must be true or false'
		);
	}
);

test.each([
	['', false],
	['false', false],
	['true', true]
])('exposes v0s vulnerabilities %s as the boolean %s', async (value, expected) => {
	config.value = '';
	config.v0s = value;
	expect((await load(event as Parameters<typeof load>[0])).v0sVulnerabilities).toBe(expected);
});

test.each(['TRUE', '1', 'invalid'])('rejects invalid v0s configuration: %s', async (value) => {
	config.value = '';
	config.v0s = value;
	await expect(load(event as Parameters<typeof load>[0])).rejects.toThrow(
		'V0S_VULNERABILITIES_ENABLED must be true or false'
	);
});

test.each([
	['2026-01-01T00:00:00.000Z', true],
	['2026-01-06T23:59:59.999Z', true],
	['2026-01-07T00:00:00.000Z', false],
	['2026-06-15T12:00:00.000Z', false],
	['2026-11-30T23:59:59.999Z', false],
	['2026-12-01T00:00:00.000Z', true],
	['2026-12-31T23:59:59.999Z', true],
	['2027-01-06T23:59:59.999Z', true],
	['2027-01-07T00:00:00.000Z', false]
])('sets the holiday season from the server UTC date (%s)', async (date, expected) => {
	vi.setSystemTime(new Date(date));

	expect((await load(event as Parameters<typeof load>[0])).holidaySeason).toBe(expected);
});

test.each([
	[true, '1', true],
	[false, '1', false],
	[true, '0', false],
	[true, 'true', false],
	[true, '', false],
	[true, null, false]
])(
	'allows holiday previews only in development (dev=%s, holiday=%s)',
	async (dev, holiday, expected) => {
		environment.dev = dev;
		if (holiday !== null) event.url.searchParams.set('holiday', holiday);

		expect((await load(event as Parameters<typeof load>[0])).holidaySeason).toBe(expected);
	}
);

test('preserves the existing layout settings', async () => {
	expect(await load(event as Parameters<typeof load>[0])).toMatchObject({
		tenantName: 'test',
		githubOrganization: 'nais',
		theme: 'dark',
		userAgent: 'test-browser'
	});
});

test('reads the Christmas opt-out cookie without changing the season', async () => {
	vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'));
	const request = {
		...event,
		cookies: {
			...event.cookies,
			get: (name: string) => (name === 'holiday-theme-disabled' ? '1' : event.cookies.get(name))
		}
	};

	expect(await load(request as Parameters<typeof load>[0])).toMatchObject({
		holidaySeason: true,
		holidayThemeDisabled: true
	});
});
