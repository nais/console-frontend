import type { UserInfo$input, UserInfo$result } from '$houdini';
import { expect, test, vi } from 'vitest';
import artifact from '../.houdini/artifacts/UserInfo';
import client from './client';

vi.mock('$app/env', () => ({ browser: true, dev: false }));
vi.mock('$app/environment', () => ({ browser: true, building: false }));

test('preserves browser deduplication of concurrent identical paginated queries', async () => {
	const response = Promise.withResolvers<Response>();
	const network = vi.fn<typeof fetch>(() => response.promise);
	const stores = [0, 1].map(() =>
		client.observe<UserInfo$result, UserInfo$input>({ artifact, enableCache: false })
	);
	const results = Promise.allSettled(
		stores.map((store) =>
			store.send({
				fetch: network,
				variables: {},
				policy: 'NetworkOnly'
			})
		)
	);
	try {
		await expect.poll(() => network.mock.calls.length).toBe(1);
	} finally {
		response.resolve(Response.json({ data: null }));
	}

	const [first, second] = await results;
	expect(first.status).toBe('fulfilled');
	expect(second).toMatchObject({ status: 'rejected', reason: { name: 'AbortError' } });
	expect(network).toHaveBeenCalledOnce();
});
