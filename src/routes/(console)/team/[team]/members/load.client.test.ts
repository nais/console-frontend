import { MembersStore, UserInfoStore } from '$houdini';
import { setClientStarted } from '$houdini/plugins/houdini-svelte/runtime/adapter.js';
import { DataSource } from 'houdini/runtime/types';
import { setImmediate } from 'node:timers/promises';
import { flushSync, mount, unmount } from 'svelte';
import { get, readable } from 'svelte/store';
import type { PageProps } from './$types';
import { load } from './+page';
import MembersPage from './+page.svelte';

vi.mock('$app/env', () => ({ browser: true, dev: false }));
vi.mock('$app/environment', () => ({ browser: true, building: false }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/state', () => ({ navigating: {}, page: { url: new URL('https://console.test') } }));
vi.mock('$houdini', async (importOriginal) => {
	const houdini = await importOriginal<typeof import('$houdini')>();
	return {
		...houdini,
		graphql: (document: string) => {
			if (document.includes('mutation CreateMemberMutation('))
				return new houdini.CreateMemberMutationStore();
			return { ...readable({ data: null }), fetch: vi.fn() };
		}
	};
});

const team = 'member-refresh-team';
const variables = {
	team,
	first: 25,
	after: '',
	orderBy: { field: 'NAME', direction: 'ASC' }
} as const;

function response(totalCount: number, edges: unknown[] = []) {
	return Response.json({
		data: {
			team: {
				__typename: 'Team',
				id: team,
				slug: team,
				members: {
					__typename: 'TeamMemberConnection',
					edges,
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

test.each([false, true])(
	'confirmed creation refreshes the same list (connection omitted: %s)',
	async (incomplete) => {
		const user = {
			__typename: 'User',
			id: 'new-member',
			email: 'new@example.com',
			name: 'New Member'
		};
		const member = { __typename: 'TeamMember', user, role: 'MEMBER' };
		const target = { __typename: 'Team', slug: team, id: team };
		const listVariables: unknown[] = [];
		const network: typeof fetch = async (_url, init) => {
			const { operationName, variables } = JSON.parse(String(init?.body));
			switch (operationName) {
				case 'Members':
					listVariables.push(variables);
					if (listVariables.length === 1) return response(0);
					return incomplete
						? Response.json({ data: { team: target } })
						: response(1, [{ __typename: 'TeamMemberEdge', cursor: '26', node: member }]);
				case 'AddMemberUser':
					return Response.json({ data: { user: { ...user, source: 'TENANT' } } });
				case 'CreateMemberMutation':
					return Response.json({
						data: { addTeamMember: { member: { ...member, team: target } } }
					});
				default:
					throw new Error(`Unexpected operation: ${operationName}`);
			}
		};
		vi.stubGlobal('fetch', network);
		vi.stubGlobal('matchMedia', () => ({
			matches: false,
			addEventListener: vi.fn(),
			removeEventListener: vi.fn()
		}));
		setClientStarted();
		const url = new URL(`https://console.test/team/${team}/members?sort=EMAIL-DESC&after=25`);
		type LoadEvent = Parameters<typeof load>[0];
		const event = { url, params: { team }, fetch: network, parent: async () => ({}) };
		const data = await load(event as LoadEvent);
		const component = mount(MembersPage, {
			target: document.body,
			props: {
				data: {
					...data,
					teamSlug: team,
					viewerIsOwner: true,
					UserInfo: new UserInfoStore()
				} as PageProps['data'],
				params: { team }
			}
		});
		const dialog = () => document.querySelector<HTMLElement>('[role="dialog"][data-state="open"]');
		const consoleError = vi.spyOn(console, 'error');
		if (incomplete) consoleError.mockImplementation(() => {});
		try {
			flushSync();
			[...document.querySelectorAll('button')]
				.find((button) => button.textContent?.trim() === 'Add member')!
				.click();
			await vi.waitFor(() => expect(dialog()).not.toBeNull());
			const input = dialog()!.querySelector<HTMLInputElement>('input[type="email"]')!;
			input.value = user.email;
			input.dispatchEvent(new Event('input', { bubbles: true }));
			dialog()!.querySelector<HTMLButtonElement>('button[type="submit"]')!.click();

			await vi.waitFor(() => {
				expect(dialog()).toBeNull();
				expect(document.body.textContent).toContain(
					incomplete
						? 'The member was added, but the member list could not be refreshed'
						: user.email
				);
			});
			expect(listVariables).toHaveLength(2);
			expect(listVariables[1]).toEqual({
				team,
				first: 25,
				after: '25',
				orderBy: { field: 'EMAIL', direction: 'DESC' }
			});
		} finally {
			consoleError.mockRestore();
			await unmount(component);
			vi.unstubAllGlobals();
		}
	}
);
