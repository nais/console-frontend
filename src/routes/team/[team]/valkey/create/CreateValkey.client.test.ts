import { flushSync, mount, tick, unmount, type ComponentProps } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
	CreateValkeyEnvironmentsStore,
	UserInfoStore,
	type ResourceCreationAccess$result
} from '$houdini';
import CreatePage from './+page.svelte';

const { fetchAccess, enhance, page } = vi.hoisted(() => ({
	fetchAccess: vi.fn(),
	enhance: vi.fn(),
	page: { form: null }
}));

vi.mock('$app/state', () => ({ page }));
vi.mock('$app/forms', () => ({ enhance }));
vi.mock('$houdini', async () => ({
	...(await import('$houdini/graphql/enums')),
	ResourceCreationAccessStore: class {
		fetch = fetchAccess;
	},
	CreateValkeyEnvironmentsStore: class {},
	UserInfoStore: class {}
}));

type Status = ResourceCreationAccess$result['viewerAccess'][number];
type PageData = ComponentProps<typeof CreatePage>['data'];

function response(
	status: Partial<Status> = {},
	callerID = 'user-1'
): { data: ResourceCreationAccess$result; errors: null } {
	return {
		data: {
			me: { __typename: 'User', id: callerID },
			viewerAccess: [
				{
					permission: 'valkeys.create',
					allowed: true,
					decision: 'ALLOWED',
					availability: null,
					...status
				}
			]
		},
		errors: null
	};
}

let component: ReturnType<typeof CreatePage> | undefined;

beforeEach(() => {
	vi.clearAllMocks();
	fetchAccess.mockResolvedValue(response());
	enhance.mockReturnValue({ destroy() {} });
});

afterEach(async () => {
	if (component) await unmount(component);
	component = undefined;
	document.body.replaceChildren();
});

async function renderPage(viewerIsMember = true) {
	const UserInfo = Object.assign(
		new UserInfoStore(),
		writable({ data: { me: { __typename: 'User', id: 'user-1' } } })
	);
	const data: Partial<PageData> = {
		teamSlug: 'my-team',
		viewerIsMember,
		UserInfo,
		CreateValkeyEnvironments: Object.assign(
			new CreateValkeyEnvironmentsStore(),
			writable({
				data: {
					team: {
						environments: [
							{ name: 'dev-fss', gcpProjectID: 'project-dev-fss' },
							{ name: 'dev-gcp', gcpProjectID: 'project-dev-gcp' },
							{ name: 'prod-gcp', gcpProjectID: 'project-prod-gcp' },
							{ name: 'dev-fss-staging', gcpProjectID: null }
						].map(({ name, gcpProjectID }) => ({
							gcpProjectID,
							environment: { name }
						}))
					}
				}
			})
		)
	};
	const props = writable(data);
	const reactiveProps = fromStore(props);
	component = mount(CreatePage, {
		target: document.body,
		props: {
			get data() {
				return reactiveProps.current as PageData;
			},
			params: { team: 'my-team' },
			form: null
		}
	});
	flushSync();
	await tick();
	return { data, props, UserInfo };
}

function submitButton() {
	return document.querySelector<HTMLButtonElement>('button[type="submit"]')!;
}

async function input(name: string, value: string) {
	const field = document.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`)!;
	field.value = value;
	field.dispatchEvent(new Event(name === 'environment' ? 'change' : 'input', { bubbles: true }));
	flushSync();
	await tick();
	flushSync();
}

test('only hides environments ending in -fss, regardless of GCP project ID', async () => {
	await renderPage();
	const select = document.querySelector<HTMLSelectElement>('select[name="environment"]')!;
	expect(Array.from(select.options, (option) => option.value)).toEqual([
		'dev-gcp',
		'prod-gcp',
		'dev-fss-staging'
	]);
});

function expectedCheck(teamSlug = 'my-team') {
	return {
		policy: 'NetworkOnly',
		variables: {
			checks: [
				{
					permission: 'valkeys.create',
					teamSlug,
					environmentName: 'dev-gcp',
					resourceName: 'cache',
					proposedLabels: [],
					checkAvailability: false,
					requireDirectTeamGrant: false
				}
			]
		}
	};
}

test.each([
	{ allowed: true, decision: 'ALLOWED', disabled: false },
	{ allowed: false, decision: 'DENIED', disabled: true },
	{ allowed: false, decision: 'UNRESOLVED_ATTRIBUTES', disabled: true }
] as const)('enforced $decision gates submission', async ({ allowed, decision, disabled }) => {
	await renderPage(false);
	fetchAccess.mockResolvedValue(response({ allowed, decision }));
	await input('name', 'cache');
	expect(submitButton().disabled).toBe(disabled);
	expect(fetchAccess).toHaveBeenCalledExactlyOnceWith(expectedCheck());
});

test('submission needs exact inputs and a fresh approval', async () => {
	await renderPage();
	expect(submitButton().disabled).toBe(true);
	expect(document.body.textContent).not.toContain(
		'Enter an instance name and select an environment'
	);
	expect(fetchAccess).not.toHaveBeenCalled();

	const pending = Promise.withResolvers<ReturnType<typeof response>>();
	fetchAccess.mockReturnValueOnce(pending.promise);
	await input('name', 'cache');
	expect(submitButton().disabled).toBe(true);
	expect(submitButton().getAttribute('aria-busy')).toBe('true');
	expect(document.body.textContent).not.toContain('Checking access...');

	pending.resolve(response());
	await tick();
	flushSync();
	expect(submitButton().disabled).toBe(false);
	expect(submitButton().hasAttribute('aria-busy')).toBe(false);

	await input('name', '');
	expect(submitButton().disabled).toBe(true);
	expect(fetchAccess).toHaveBeenCalledTimes(1);
});

test.each(['graphql', 'network'])(
	'%s errors revoke the previous allow and are displayed',
	async (kind) => {
		await renderPage();
		await input('name', 'cache');
		expect(submitButton().disabled).toBe(false);
		if (kind === 'graphql') {
			fetchAccess.mockResolvedValueOnce({
				...response(),
				errors: [{ message: 'Access check unavailable' }]
			});
		} else {
			fetchAccess.mockRejectedValueOnce(new Error('Access check unavailable'));
		}
		await input('environment', 'prod-gcp');
		expect(submitButton().disabled).toBe(true);
		expect(document.body.textContent).toContain('Access check unavailable');
	}
);

test('ignores a late allow for a previous target', async () => {
	await renderPage();
	const oldTarget = Promise.withResolvers<ReturnType<typeof response>>();
	const newTarget = Promise.withResolvers<ReturnType<typeof response>>();
	fetchAccess.mockReturnValueOnce(oldTarget.promise).mockReturnValueOnce(newTarget.promise);
	await input('name', 'old-cache');
	await input('name', 'new-cache');

	newTarget.resolve(response({ allowed: false, decision: 'DENIED' }));
	await tick();
	flushSync();
	oldTarget.resolve(response());
	await tick();
	flushSync();
	expect(submitButton().disabled).toBe(true);
	expect(document.body.textContent).toContain('Requires valkeys.create for this draft in dev-gcp.');
});

test('returning to a previously allowed name requires a fresh check', async () => {
	await renderPage();
	await input('name', 'cache');
	expect(submitButton().disabled).toBe(false);
	const pending = Promise.withResolvers<ReturnType<typeof response>>();
	fetchAccess.mockResolvedValueOnce(response({ allowed: false, decision: 'DENIED' }));
	await input('name', 'other-cache');
	fetchAccess.mockReturnValueOnce(pending.promise);
	await input('name', 'cache');
	expect(submitButton().disabled).toBe(true);
	pending.resolve(response());
	await tick();
	flushSync();
	expect(submitButton().disabled).toBe(false);
});

test('switching team invalidates an allow even with the same form inputs', async () => {
	const { data, props } = await renderPage();
	await input('name', 'cache');
	expect(submitButton().disabled).toBe(false);
	props.set({ ...data, teamSlug: 'other-team' });
	flushSync();
	expect(submitButton().disabled).toBe(true);
	await tick();
	flushSync();
	expect(fetchAccess).toHaveBeenLastCalledWith(expectedCheck('other-team'));
	expect(submitButton().disabled).toBe(false);
});

test('switching caller invalidates an allow and rejects responses for the old caller', async () => {
	const { UserInfo } = await renderPage();
	await input('name', 'cache');
	expect(submitButton().disabled).toBe(false);
	UserInfo.set({ data: { me: { __typename: 'User', id: 'user-2' } } });
	flushSync();
	expect(submitButton().disabled).toBe(true);
	await tick();
	flushSync();
	expect(submitButton().disabled).toBe(true);
	expect(document.body.textContent).toContain('Your session has changed');
	fetchAccess.mockResolvedValueOnce(response({}, 'user-2'));
	[...document.querySelectorAll('button')]
		.find((button) => button.textContent?.trim() === 'Retry access check')!
		.click();
	await tick();
	flushSync();
	expect(submitButton().disabled).toBe(false);
});

test('cancels enhanced submissions without a current allow', async () => {
	await renderPage();
	const submit = enhance.mock.calls.at(-1)![1];
	const cancel = vi.fn();
	submit({ cancel });
	expect(cancel).toHaveBeenCalledOnce();
});
