import { flushSync, mount, tick, unmount, type ComponentProps } from 'svelte';
import { writable } from 'svelte/store';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
	CreateValkeyAvailabilityStore,
	UserInfoStore,
	ValkeysStore,
	type CreateValkeyAvailability$result
} from '$houdini';
import { pushState } from '$app/navigation';
import ValkeysPage from './+page.svelte';

vi.mock('$app/state', () => ({
	page: {
		params: { team: 'my-team' },
		url: new URL('http://localhost/team/my-team/valkey'),
		data: { tenantName: 'example' },
		state: {},
		form: null
	}
}));
vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	preloadData: vi.fn(),
	pushState: vi.fn()
}));
vi.mock('$app/forms', () => ({ enhance: vi.fn() }));
vi.mock('$houdini', async () => ({
	...(await import('$houdini/graphql/enums')),
	CreateValkeyAvailabilityStore: class {},
	UserInfoStore: class {},
	ValkeysStore: class {}
}));

type Status = CreateValkeyAvailability$result['viewerAccess'][number];
type PageData = ComponentProps<typeof ValkeysPage>['data'];
let component: ReturnType<typeof ValkeysPage> | undefined;

beforeEach(() => {
	vi.clearAllMocks();
	vi.stubGlobal('matchMedia', () => ({
		matches: false,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	}));
});

afterEach(async () => {
	if (component) await unmount(component);
	component = undefined;
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

async function renderPage(status: Status, viewerIsMember = true) {
	const accessData: CreateValkeyAvailability$result = {
		me: { __typename: 'User', id: 'user-1' },
		viewerAccess: [status]
	};
	const accessState = writable({
		data: accessData,
		errors: null as { message: string }[] | null,
		variables: { team: 'my-team' },
		fetching: false
	});
	const UserInfo = Object.assign(
		new UserInfoStore(),
		writable({ data: { me: { __typename: 'User', id: 'user-1' } } })
	);
	const data: Partial<PageData> = {
		teamSlug: 'my-team',
		viewerIsMember,
		UserInfo,
		CreateValkeyAvailability: Object.assign(new CreateValkeyAvailabilityStore(), accessState),
		Valkeys: Object.assign(
			new ValkeysStore(),
			writable({
				errors: null,
				data: {
					team: {
						slug: 'my-team',
						valkeys: {
							edges: [],
							facets: { environments: [], tiers: [], labels: [] },
							pageInfo: {
								totalCount: 0,
								hasNextPage: false,
								hasPreviousPage: false,
								pageStart: 0,
								pageEnd: 0
							}
						}
					}
				}
			})
		)
	};
	component = mount(ValkeysPage, {
		target: document.body,
		props: { data: data as PageData, params: { team: 'my-team' } }
	});
	flushSync();
	await tick();
	return { accessState, UserInfo };
}

function createButton() {
	return [...document.querySelectorAll('a')].find(
		(link) => link.textContent?.trim() === 'Create Valkey'
	);
}

test('disables Create Valkey when no eligible environment is available', async () => {
	await renderPage({ preview: false, availability: 'UNAVAILABLE' });
	const button = createButton();
	expect(button).toBeDefined();
	expect(button?.getAttribute('aria-disabled')).toBe('true');
	expect(button?.hasAttribute('href')).toBe(false);
	button?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
	expect(pushState).not.toHaveBeenCalled();
});

test.each(['AVAILABLE', 'NEEDS_INPUT'] as const)(
	'%s enables Create Valkey even for a non-member',
	async (availability) => {
		await renderPage({ preview: false, availability }, false);
		expect(createButton()?.getAttribute('aria-disabled')).toBeNull();
		expect(createButton()?.getAttribute('href')).toBe('/team/my-team/valkey/create');
	}
);

test.each(['AVAILABLE', 'UNAVAILABLE'] as const)(
	'preview %s preserves the enabled member button',
	async (availability) => {
		await renderPage({ preview: true, availability });
		expect(createButton()?.getAttribute('aria-disabled')).toBeNull();
		expect(createButton()?.hasAttribute('href')).toBe(true);
	}
);

test('preview availability keeps the legacy button hidden for non-members', async () => {
	await renderPage({ preview: true, availability: 'AVAILABLE' }, false);
	expect(createButton()).toBeUndefined();
});

test('missing availability does not enable Create Valkey', async () => {
	await renderPage({ preview: false, availability: null });
	expect(createButton()?.getAttribute('aria-disabled')).toBe('true');
});

test('loading invalidates the previously approved list-page button', async () => {
	const { accessState } = await renderPage({ preview: false, availability: 'AVAILABLE' });
	accessState.update((value) => ({ ...value, fetching: true }));
	flushSync();
	expect(createButton()?.getAttribute('aria-disabled')).toBe('true');
});

test('query errors disable Create Valkey and are displayed', async () => {
	const { accessState } = await renderPage({ preview: false, availability: 'AVAILABLE' });
	accessState.update((value) => ({ ...value, errors: [{ message: 'Access unavailable' }] }));
	flushSync();
	expect(createButton()?.getAttribute('aria-disabled')).toBe('true');
	expect(document.body.textContent).toContain('Access unavailable');
});

test('changing caller invalidates the previous list-page approval', async () => {
	const { UserInfo } = await renderPage({ preview: false, availability: 'AVAILABLE' });
	UserInfo.set({ data: { me: { __typename: 'User', id: 'user-2' } } });
	flushSync();
	expect(createButton()?.getAttribute('aria-disabled')).toBe('true');
});

test('an approval for a different team cannot enable the list-page button', async () => {
	const { accessState } = await renderPage({ preview: false, availability: 'AVAILABLE' });
	accessState.update((value) => ({ ...value, variables: { team: 'other-team' } }));
	flushSync();
	expect(createButton()?.getAttribute('aria-disabled')).toBe('true');
});
