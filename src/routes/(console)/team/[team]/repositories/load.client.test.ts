import { RepositoriesStore } from '$houdini';
import { setImmediate } from 'node:timers/promises';
import { get } from 'svelte/store';
import { load } from './+page';

vi.mock('$app/env', () => ({ browser: true, dev: false }));
vi.mock('$app/environment', () => ({ browser: true, building: false }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/state', () => ({ page: {} }));

const team = 'repository-refresh-team';
const variables = {
	team,
	first: 25,
	after: '',
	orderBy: { field: 'NAME', direction: 'ASC' },
	filter: { name: '' }
} as const;

function response(totalCount: number) {
	return Response.json({
		data: {
			team: {
				__typename: 'Team',
				id: team,
				viewerIsMember: true,
				viewerIsOwner: false,
				repositories: {
					__typename: 'RepositoryConnection',
					edges: [],
					pageInfo: {
						__typename: 'PageInfo',
						hasNextPage: false,
						hasPreviousPage: false,
						pageStart: 0,
						pageEnd: 0,
						totalCount,
						startCursor: null,
						endCursor: null
					}
				}
			}
		}
	});
}

test('waits for the initial network response even with a cached list, then refreshes from the network', async () => {
	await new RepositoriesStore().fetch({
		variables,
		policy: 'NetworkOnly',
		fetch: async () => response(1)
	});
	const initial = Promise.withResolvers<Response>();
	const started = Promise.withResolvers<void>();
	const network = vi
		.fn<typeof fetch>()
		.mockImplementationOnce(() => {
			started.resolve();
			return initial.promise;
		})
		.mockImplementationOnce(async () => response(2));
	type LoadEvent = Parameters<typeof load>[0];
	const event: Pick<LoadEvent, 'url' | 'params' | 'fetch' | 'parent'> = {
		url: new URL(`https://console.test/team/${team}/repositories`),
		params: { team },
		fetch: network,
		parent: vi.fn().mockResolvedValue({})
	};

	let loaded = false;
	const navigation = load(event as LoadEvent).then((data) => {
		loaded = true;
		return data;
	});
	try {
		await Promise.race([started.promise, navigation]);
		await setImmediate();
		expect(loaded).toBe(false);
	} finally {
		initial.resolve(response(1));
	}

	const { Repositories } = await navigation;
	const result = await Repositories.fetch({
		fetch: network,
		policy: 'NetworkOnly',
		variables: get(Repositories).variables!
	});
	expect(network).toHaveBeenCalledTimes(2);
	expect(result.errors).toBeNull();
	expect(result.data?.team?.repositories.pageInfo.totalCount).toBe(2);
});
