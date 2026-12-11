import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import houdini from 'houdini/vite';
import { defineConfig, loadEnv } from 'vite';

function isAssetBaseUrl(value: string): value is '' | `http://${string}` | `https://${string}` {
	return value === '' || value.startsWith('http://') || value.startsWith('https://');
}

function isBasePath(value: string): value is '' | `/${string}` {
	return value === '' || value.startsWith('/');
}

export default defineConfig((mode) => {
	const env = loadEnv(mode.mode, process.cwd());
	const assets = process.env.ASSET_BASE_URL ?? '';
	const base = process.env.DEMO_BASE_PATH ?? '';
	if (!isBasePath(base)) throw new Error('DEMO_BASE_PATH must be empty or start with /');
	if (!isAssetBaseUrl(assets)) {
		throw new Error('ASSET_BASE_URL must be an absolute HTTP(S) URL');
	}
	if (env.VITE_SCHEMA_ENDPOINT) {
		process.env.VITE_SCHEMA_ENDPOINT ??= env.VITE_SCHEMA_ENDPOINT;
	}

	const headers = (): { [header: string]: string } => {
		const email = env?.VITE_API_USER_EMAIL;

		if (!email) {
			return {};
		}

		console.log('Using email for proxy:', email);
		return {
			'X-User-Email': email
		};
	};

	const targetProxy = env.VITE_PROXY_ENDPOINT ?? 'http://127.0.0.1:3000';

	return {
		plugins: [
			tailwindcss(),
			houdini(),
			sveltekit({
				adapter: adapter(),
				paths: {
					assets,
					base,
					relative: base === ''
				},
				alias: {
					$houdini: '.houdini/'
				},
				compilerOptions: {
					experimental: {
						async: true
					}
				},
				experimental: {
					explicitEnvironmentVariables: true,
					handleRenderingErrors: true
				}
			})
		],
		optimizeDeps: {
			exclude: ['svelte-highlight'],
			rolldownOptions: {
				// Vite scans .svelte subpaths before applying optimizeDeps.exclude.
				// Leave these components to the Svelte plugin instead of the dependency scanner.
				external: [/^svelte-highlight\/.*\.svelte$/]
			}
		},
		server: {
			host: '0.0.0.0',
			proxy: {
				'/api/loki': {
					target: targetProxy,
					headers: headers(),
					changeOrigin: targetProxy.indexOf('127.0.0.1') < 0
				},
				'/graphql': {
					target: targetProxy,
					headers: headers(),
					changeOrigin: targetProxy.indexOf('127.0.0.1') < 0
				},
				'/oauth2': {
					target: targetProxy,
					changeOrigin: targetProxy.indexOf('127.0.0.1') < 0
				}
			}
		}
	};
});
