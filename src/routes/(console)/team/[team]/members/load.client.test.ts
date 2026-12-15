import { MembersStore } from '$houdini';
import { setClientStarted } from '$houdini/plugins/houdini-svelte/runtime/adapter.js';
import { DataSource } from 'houdini/runtime/types';
import { setImmediate } from 'node:timers/promises';
import { get } from 'svelte/store';
import { load } from './+page';

vi.mock('$app/env', () => ({ browser: true, dev: false }));
vi.mock('$app/environment', () => ({ browser: true, building: false }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/state', () => ({ page: {} }));

const team = 'member-refresh-team';
const variables = {
	team,
	first: 25,
	after: '',
	orderBy: { field: 'NAME', direction: 'ASC' }
} as const;

function response(totalCount: number) {
	return Response.json({
		data: {
			team: {
				__typename: 'Team',
				id: team,
				slug: team,
				members: {
					__typename: 'TeamMemberConnection',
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

test('waits for the route network response before a membership change can refresh the cached list', async () => {
	setClientStarted();
	await new MembersStore().fetch({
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
		.mockImplementationOnce(async () => response(0));
	type LoadEvent = Parameters<typeof load>[0];
	const event: Pick<LoadEvent, 'url' | 'params' | 'fetch' | 'parent'> = {
		url: new URL(`https://console.test/team/${team}/members`),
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

	const { Members } = await navigation;
	const result = await Members.fetch({
		fetch: network,
		policy: 'NetworkOnly',
		variables: get(Members).variables!
	});
	expect(network).toHaveBeenCalledTimes(2);
	expect(result.source).toBe(DataSource.Network);
	expect(get(Members).data?.team.members.pageInfo.totalCount).toBe(0);
});
