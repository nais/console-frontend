import { defineConfig } from '@playwright/test';

const consoleUrl = process.env.CONSOLE_E2E_URL;
const fixture = consoleUrl ? '' : (process.env.CONSOLE_E2E_FIXTURE ?? '');

if (fixture !== '' && fixture !== 'components' && fixture !== 'authentication') {
	throw new Error('CONSOLE_E2E_FIXTURE must be "components" or "authentication".');
}

const localProjects = [
	{
		name: 'components',
		testIgnore: ['**/auth.spec.ts', '**/workload-list.spec.ts', '**/home-network.spec.ts']
	},
	{
		name: 'authentication',
		testMatch: ['**/auth.spec.ts', '**/workload-list.spec.ts'],
		use: { baseURL: 'http://127.0.0.1:4176' }
	}
];

const authenticationServer = {
	command: 'pnpm run build && node tests/browser/auth-server.mjs',
	env: { VITE_SCHEMA_ENDPOINT: '' },
	url: 'http://127.0.0.1:4176/isAlive',
	timeout: 180_000,
	reuseExistingServer: false
};
const componentCommand =
	'pnpm exec vite --config tests/browser/vite.config.ts --host 127.0.0.1 --port 4175 --strictPort';
const componentServer = {
	command:
		fixture === 'components'
			? `pnpm --filter @nais/ui build && pnpm exec svelte-kit sync && pnpm exec houdini generate && ${componentCommand}`
			: componentCommand,
	env: { VITE_SCHEMA_ENDPOINT: '' },
	url: 'http://127.0.0.1:4175/tests/browser/action-menu.html',
	timeout: 60_000
};
const localServers = {
	components: [componentServer],
	authentication: [authenticationServer]
};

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
		: localProjects.filter((project) => !fixture || project.name === fixture),
	webServer: consoleUrl
		? undefined
		: fixture
			? localServers[fixture]
			: [authenticationServer, componentServer]
});
