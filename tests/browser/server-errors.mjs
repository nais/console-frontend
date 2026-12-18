import assert from 'node:assert/strict';
import { Server } from '../../.svelte-kit/output/server/index.js';
import { manifest } from '../../.svelte-kit/output/server/manifest.js';

const server = new Server(manifest);
await server.init({ env: { LEGACY_DEPLOY_DISABLED: 'synthetic-private-invalid' } });
globalThis.fetch = () => {
	assert.fail('The error fixture must not contact the network');
};

let time = 0;
performance.now = () => (time += 1_250);

function respond(path) {
	return server.respond(
		new Request(`http://console.invalid${path}?marker=synthetic-private-query`),
		{}
	);
}

const html = await respond('/login');
assert.equal(html.status, 500);
assert.equal(html.headers.get('Cache-Control'), 'private, no-store');
assert.equal(html.headers.get('X-Content-Type-Options'), 'nosniff');
const body = await html.text();
assert.match(body, /Internal Error/);
assert.doesNotMatch(body, /LEGACY_DEPLOY_DISABLED/);

const data = await respond('/login/__data.json');
assert.equal(data.status, 200);
assert.equal(data.headers.get('Cache-Control'), 'private, no-store');
assert.equal(data.headers.get('X-Content-Type-Options'), 'nosniff');
const { nodes } = await data.json();
assert.deepEqual(
	nodes.find(({ type }) => type === 'error'),
	{
		type: 'error',
		error: { message: 'Internal Error' }
	}
);
