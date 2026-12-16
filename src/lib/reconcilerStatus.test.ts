import type { LoadEvent } from '@sveltejs/kit';
import { vi } from 'vitest';
import { loadReconcilerStatus } from './reconcilerStatus.js';

vi.mock('$app/environment', () => ({ browser: false, building: false }));
vi.mock('$app/env', () => ({ browser: false, dev: false }));

function page(end: number, hasNextPage: boolean, hasErrors = false) {
	return Response.json({
		data: {
			reconcilers: {
				edges: Array.from({ length: 25 }, (_, i) => ({
					node: { id: String(end - i), errors: { pageInfo: { totalCount: hasErrors ? 1 : 0 } } }
				})),
				pageInfo: { hasNextPage, endCursor: String(end) }
			}
		}
	});
}

function loadPages(fetch: typeof globalThis.fetch) {
	return loadReconcilerStatus({ event: { fetch, parent: async () => ({}) } as LoadEvent });
}

test('reads all pages and starts the next round at 25 again', async () => {
	const network = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(page(25, true))
		.mockResolvedValueOnce(page(50, true, true))
		.mockResolvedValueOnce(page(75, false))
		.mockResolvedValueOnce(page(25, false));

	await expect(loadPages(network)).resolves.toMatchObject({ hasErrors: true });
	await expect(loadPages(network)).resolves.toMatchObject({ hasErrors: false });
	expect(network.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).variables)).toEqual([
		{ first: 25, after: null },
		{ first: 25, after: '25' },
		{ first: 25, after: '50' },
		{ first: 25, after: null }
	]);
});

test('confirms status when the final page is empty and has no cursor', async () => {
	const network = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(page(25, true))
		.mockResolvedValueOnce(
			Response.json({
				data: { reconcilers: { edges: [], pageInfo: { hasNextPage: false, endCursor: null } } }
			})
		);

	await expect(loadPages(network)).resolves.toMatchObject({ hasErrors: false });
	expect(network).toHaveBeenCalledTimes(2);
});

test('rejects pagination that returns a cursor already seen in the current round', async () => {
	const network = vi
		.fn<typeof fetch>()
		.mockResolvedValueOnce(page(25, true))
		.mockResolvedValueOnce(page(50, true))
		.mockResolvedValueOnce(page(25, true));

	await expect(loadPages(network)).rejects.toThrow('pagination did not advance');
	expect(network).toHaveBeenCalledTimes(3);
});

test.each([
	[{ reconcilers: { edges: [] } }, 'Incomplete reconciler status response'],
	[
		{ reconcilers: { edges: [{ node: {} }], pageInfo: { hasNextPage: false } } },
		'Invalid reconciler error count'
	],
	[
		{ reconcilers: { edges: [], pageInfo: { hasNextPage: true } } },
		'Missing next cursor for reconciler status'
	]
])('rejects a successful HTTP response with incomplete status: %j', async (data, error) => {
	const network = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ data }));
	await expect(loadPages(network)).rejects.toThrow(error);
	expect(network).toHaveBeenCalledTimes(1);
});
