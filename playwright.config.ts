import { defineConfig } from '@playwright/test';

const consoleUrl = process.env.CONSOLE_E2E_URL;

export default defineConfig({
	testDir: './tests/browser',
	testMatch: consoleUrl ? '**/home-network.spec.ts' : undefined,
	testIgnore: consoleUrl ? undefined : '**/home-network.spec.ts',
	fullyParallel: true,
	forbidOnly: Boolean(process.env.CI),
	retries: process.env.CI ? 2 : 0,
	workers: 2,
	reporter: 'list',
	use: {
		baseURL: consoleUrl ?? 'http://127.0.0.1:4175',
		trace: 'retain-on-failure'
	},
	projects: consoleUrl
		? [{ name: 'live' }]
		: [
				{
					name: 'components',
					testIgnore: ['**/auth.spec.ts', '**/workload-list.spec.ts', '**/home-network.spec.ts']
				},
				{
					name: 'authentication',
					testMatch: ['**/auth.spec.ts', '**/workload-list.spec.ts'],
					use: { baseURL: 'http://127.0.0.1:4176' }
				}
			],
	webServer: consoleUrl
		? undefined
		: [
				{
					command:
						'pnpm exec vite --config tests/browser/vite.config.ts --host 127.0.0.1 --port 4175 --strictPort',
					url: 'http://127.0.0.1:4175/tests/browser/action-menu.html',
					timeout: 60_000
				},
				{
					command: 'pnpm run build && node tests/browser/auth-server.mjs',
					env: { VITE_SCHEMA_ENDPOINT: '' },
					url: 'http://127.0.0.1:4176/isAlive',
					timeout: 180_000
				}
			]
});
