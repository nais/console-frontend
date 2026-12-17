import { cache, CurrentDeployKeyStore } from '$houdini';
import type { UpdateTeamEnvironmentInput, UpdateTeamInput } from '$houdini/graphql/inputs';
import { setClientStarted } from '$houdini/plugins/houdini-svelte/runtime/adapter.js';
import { buildSchema, graphql, GraphQLError, GraphQLSchema } from 'graphql';
import { readFileSync } from 'node:fs';
import { setImmediate } from 'node:timers/promises';
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import type { PageData } from './$types';
import { load } from './+page';
import SettingsPage from './+page.svelte';

vi.mock('$app/env', () => ({ browser: true, dev: false }));
vi.mock('$app/environment', () => ({ browser: true, building: false }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/paths', () => ({ resolve: () => '/team/example/repositories' }));
vi.mock('$app/state', () => ({ page: { data: {} } }));
vi.mock('#lib/domain/activity/TeamActivityCard.svelte', () => ({ default: vi.fn() }));
vi.mock('$houdini', async (importOriginal) => {
	const houdini = await importOriginal<typeof import('$houdini')>();
	const stores = {
		RotateDeployKey: houdini.RotateDeployKeyStore,
		CurrentDeployKey: houdini.CurrentDeployKeyStore,
		UpdateTeamDescription: houdini.UpdateTeamDescriptionStore,
		UpdateTeamDefaultSlackChannel: houdini.UpdateTeamDefaultSlackChannelStore,
		UpdateTeamSlackAlertsChannel: houdini.UpdateTeamSlackAlertsChannelStore,
		GetTeamDeleteKey: houdini.GetTeamDeleteKeyStore
	};
	return {
		...houdini,
		graphql: (document: string) => {
			const name = /^\s*(?:query|mutation)\s+(\w+)/.exec(document)?.[1];
			if (name && Object.hasOwn(stores, name)) return new stores[name as keyof typeof stores]();
			throw new Error(`Unexpected operation: ${name}`);
		}
	};
});

const apiSchema = buildSchema(readFileSync('schema.graphql', 'utf8'), { assumeValid: true });
const schema = new GraphQLSchema({
	...apiSchema.toConfig(),
	directives: apiSchema.getDirectives().filter(({ name }) => name !== 'defer' && name !== 'stream')
});

function fixtureKey(slug: string, version: number) {
	return {
		id: `${slug}-key`,
		key: `fixture-key-${version}`,
		created: '2025-01-01T00:00:00Z',
		expires: '2027-01-01T00:00:00Z'
	};
}

function teamFixture(slug: string, version = 0) {
	return {
		id: slug,
		slug,
		lastSuccessfulSync: null,
		purpose: `${slug} description`,
		slackChannel: '#alerts',
		deploymentKey: version ? fixtureKey(slug, version) : null,
		environments: [
			{
				id: `${slug}-dev`,
				environment: { id: 'dev', name: 'dev' },
				gcpProjectID: null,
				slackAlertsChannel: '#dev-alerts'
			}
		],
		externalResources: {}
	};
}

let teams: Record<string, ReturnType<typeof teamFixture>>;
const deliver = vi.fn(async (_operation: string, response: Response) => response);
const changeKey = vi.fn(({ input }: { input: { teamSlug: string } }) => {
	const team = teams[input.teamSlug];
	team.deploymentKey = fixtureKey(input.teamSlug, changeKey.mock.calls.length);
	return { deploymentKey: team.deploymentKey };
});

function updateTeam({ input }: { input: UpdateTeamInput }) {
	const team = teams[input.slug];
	if (input.purpose != null) team.purpose = input.purpose.trim();
	if (input.slackChannel != null) team.slackChannel = input.slackChannel.trim();
	return { team: { ...team } };
}
const saveTeam = vi.fn(async (args: Parameters<typeof updateTeam>[0]) => updateTeam(args));
const saveEnvironment = vi.fn(({ input }: { input: UpdateTeamEnvironmentInput }) => {
	const environment = teams[input.slug].environments.find(
		({ environment }) => environment.name === input.environmentName
	)!;
	if (input.slackAlertsChannel != null) environment.slackAlertsChannel = input.slackAlertsChannel;
	return { teamEnvironment: { ...environment } };
});

const network = vi.fn<typeof fetch>(async (_url, init) => {
	const { query, operationName, variables } = JSON.parse(String(init?.body));
	const response = await graphql({
		schema,
		source: query,
		operationName,
		variableValues: variables,
		rootValue: {
			team: ({ slug }: { slug: string }) => ({ ...teams[slug] }),
			changeDeploymentKey: changeKey,
			updateTeam: saveTeam,
			updateTeamEnvironment: saveEnvironment
		}
	});
	return deliver(operationName, Response.json(response));
});

async function loadTeam(team: string): Promise<PageData> {
	type LoadEvent = Parameters<typeof load>[0];
	const url = new URL(`https://console.test/team/${team}/settings`);
	const parent = {
		teamSlug: team,
		viewerIsMember: true,
		viewerIsOwner: false,
		legacyDeployDisabled: false
	} satisfies Partial<Awaited<ReturnType<LoadEvent['parent']>>>;
	const event: Pick<LoadEvent, 'url' | 'route' | 'params' | 'fetch' | 'parent'> = {
		url,
		route: { id: '/(console)/team/[team]/settings' },
		params: { team },
		fetch: network,
		parent: async () => parent as Awaited<ReturnType<LoadEvent['parent']>>
	};
	return { ...parent, ...(await load(event as LoadEvent)) } as PageData;
}

const route = fromStore(writable<PageData>());

beforeEach(async () => {
	vi.stubGlobal(
		'ResizeObserver',
		class {
			observe = vi.fn();
			unobserve = vi.fn();
		}
	);
	vi.stubGlobal('matchMedia', () => ({
		matches: false,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	}));
	vi.stubGlobal('fetch', network);
	teams = { example: teamFixture('example'), other: teamFixture('other', 1) };
	setClientStarted();
	route.current = await loadTeam('example');
	const component = mount(SettingsPage, {
		target: document.body,
		props: {
			get params() {
				return { team: route.current.teamSlug };
			},
			get data() {
				return route.current;
			}
		}
	});
	flushSync();
	return () => unmount(component);
});

afterEach(() => {
	cache.reset();
	vi.resetAllMocks();
	vi.unstubAllGlobals();
});

function button(name: string, root: ParentNode = document) {
	const control = [...root.querySelectorAll('button')].find(
		(element) => (element.getAttribute('aria-label') ?? element.textContent?.trim()) === name
	);
	expect(control).toBeDefined();
	return control!;
}

function click(name: string, root: ParentNode = document) {
	button(name, root).click();
	flushSync();
}

function dialog() {
	return document.querySelector<HTMLElement>('[role="dialog"][data-state="open"]');
}

function edit(name: string, draft: string, scope: ParentNode = document) {
	click(`Edit ${name}`, scope);
	const input = scope.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')!;
	input.value = draft;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	return input;
}

function requests(operation: string) {
	return deliver.mock.calls.filter(([name]) => name === operation);
}

test('links a confirmed new key after a read-only recovery, without starting a second write', async () => {
	const subscribe = CurrentDeployKeyStore.prototype.subscribe;
	const releases: ReturnType<typeof vi.fn>[] = [];
	const subscription = vi
		.spyOn(CurrentDeployKeyStore.prototype, 'subscribe')
		.mockImplementation(function (this: CurrentDeployKeyStore, ...args) {
			const release = vi.fn(subscribe.apply(this, args));
			releases.push(release);
			return release;
		});
	onTestFinished(() => {
		subscription.mockRestore();
	});

	const firstRead = Promise.withResolvers<Response>();
	deliver.mockImplementation((name, response) => {
		return name === 'CurrentDeployKey' && requests(name).length === 1
			? firstRead.promise
			: Promise.resolve(response);
	});
	click('Create key');
	const create = button('Create key', dialog()!);
	create.click();
	create.click();
	await vi.waitFor(() => expect(requests('CurrentDeployKey')).toHaveLength(1));
	expect(button('Cancel', dialog()!).disabled).toBe(true);
	expect(releases).toHaveLength(1);
	expect(releases[0]).not.toHaveBeenCalled();

	firstRead.reject(new Error('fixture-key-1'));
	await vi.waitFor(() => expect(dialog()?.textContent).toContain('The deploy key was created'));
	expect(dialog()?.textContent).not.toContain('fixture-key-1');
	expect(releases[0]).toHaveBeenCalledOnce();
	click('Check current key', dialog()!);

	await vi.waitFor(() => expect(dialog()).toBeNull());
	expect(releases).toHaveLength(2);
	expect(releases[1]).toHaveBeenCalledOnce();
	expect(button('Copy key')).toBeDefined();
	expect(button('Rotate key')).toBeDefined();
	click('Show deploy key');
	expect(document.querySelector('[aria-labelledby="deploy-key-heading"]')?.textContent).toContain(
		'fixture-key-1'
	);
	expect(changeKey.mock.calls.map(([args]) => args)).toEqual([{ input: { teamSlug: 'example' } }]);
});

test.each([
	{ action: 'Create key', failure: 'partial response' },
	{ action: 'Rotate key', failure: 'network failure' }
])(
	'$action: an ambiguous $failure blocks writes across closing and reopening until a fresh read',
	async ({ action, failure }) => {
		if (action === 'Rotate key') {
			teams.example.deploymentKey = fixtureKey('example', 0);
			route.current = await loadTeam('example');
			flushSync();
		}
		deliver.mockImplementation(async (name, response) => {
			if (name === 'RotateDeployKey' && requests(name).length === 1) {
				if (failure === 'network failure') throw new Error('fixture-key-1');
				return Response.json({
					...(await response.json()),
					errors: [{ message: 'fixture-key-1' }]
				});
			}
			if (name === 'CurrentDeployKey' && requests(name).length === 1) {
				return Response.json({ data: null, errors: [{ message: 'fixture-key-1' }] });
			}
			return response;
		});
		click(action);
		click(action, dialog()!);
		await vi.waitFor(() =>
			expect(dialog()?.textContent).toContain('The deploy key may have changed')
		);
		expect(dialog()?.textContent).not.toContain('fixture-key-1');
		click('Cancel', dialog()!);
		expect(dialog()).toBeNull();
		click('Check current key');
		expect(dialog()?.textContent).not.toContain('Create key');
		click('Check current key', dialog()!);
		await vi.waitFor(() => expect(dialog()).toBeNull());
		expect(changeKey).toHaveBeenCalledTimes(1);
		expect(
			document.querySelector('[aria-labelledby="deploy-key-heading"]')?.textContent
		).not.toContain('Create key');

		const keySection = document.querySelector('[aria-labelledby="deploy-key-heading"]')!;
		click('Show deploy key');
		expect(keySection.textContent).toContain('fixture-key-1');
		const rotation = Promise.withResolvers<void>();
		deliver.mockImplementation(async (name, response) => {
			if (name === 'RotateDeployKey') await rotation.promise;
			return response;
		});
		click('Rotate key');
		expect(changeKey).toHaveBeenCalledTimes(1);
		click('Rotate key', dialog()!);
		expect(keySection.textContent).not.toContain('fixture-key-1');
		rotation.resolve();
		await vi.waitFor(() => expect(dialog()).toBeNull());
		expect(changeKey).toHaveBeenCalledTimes(2);
		expect(requests('CurrentDeployKey')).toHaveLength(2);
		expect(keySection.textContent).not.toContain('fixture-key-2');
		click('Show deploy key');
		expect(keySection.textContent).toContain('fixture-key-2');
	}
);

test('shows environment validation at the submitting editor and preserves the draft', async () => {
	const message = "A valid channel name starts with a '#' and is between 3 and 80 characters long.";
	saveEnvironment.mockImplementationOnce(() => {
		throw new GraphQLError(message, { extensions: { field: 'slackAlertsChannel' } });
	});
	const input = edit('dev Slack alert channel', 'bad-channel');
	const editor = input.closest('dd')!;
	click('Save', editor);
	await vi.waitFor(() =>
		expect(editor.querySelector('[role="alert"]')?.textContent).toContain(message)
	);
	expect(input.value).toBe('bad-channel');

	input.value = '#new-dev';
	input.dispatchEvent(new Event('input', { bubbles: true }));
	click('Save', editor);
	await vi.waitFor(() => expect(editor.querySelector('input')).toBeNull());
	expect(editor.textContent).toContain('#new-dev');
	expect(saveEnvironment.mock.lastCall?.[0]).toEqual({
		input: { slug: 'example', environmentName: 'dev', slackAlertsChannel: '#new-dev' }
	});
});

test('concurrent description and default Slack saves only normalize the changed fields', async () => {
	const description = document.querySelector('section[aria-labelledby="description-heading"]')!;
	const slack = document.querySelector('section[aria-labelledby="slack-heading"]')!;
	const slackExecution = Promise.withResolvers<void>();
	const descriptionDelivery = Promise.withResolvers<void>();
	saveTeam.mockImplementationOnce(async (args) => {
		await slackExecution.promise;
		return updateTeam(args);
	});
	deliver.mockImplementation(async (name, response) => {
		if (name === 'UpdateTeamDescription') await descriptionDelivery.promise;
		return response;
	});
	edit('default Slack channel', '#new-alerts', slack);
	edit('description', 'New description', description);
	click('Save', slack);
	try {
		await vi.waitFor(() => expect(saveTeam).toHaveBeenCalledTimes(1));
		click('Save', description);
		await vi.waitFor(() => expect(requests('UpdateTeamDescription')).toHaveLength(1));
		slackExecution.resolve();
		await vi.waitFor(() => expect(slack.querySelector('input')).toBeNull());
		expect(saveTeam.mock.calls.map(([{ input }]) => input)).toEqual([
			{ slug: 'example', slackChannel: '#new-alerts' },
			{ slug: 'example', purpose: 'New description' }
		]);
		expect(description.querySelector('textarea')?.readOnly).toBe(true);
		expect(button('Cancel', description).disabled).toBe(true);
		expect(slack.textContent).toContain('#new-alerts');
	} finally {
		slackExecution.resolve();
		descriptionDelivery.resolve();
	}
	await vi.waitFor(() => {
		expect(description.querySelector('textarea')).toBeNull();
		expect(slack.querySelector('input')).toBeNull();
	});
	expect(description.textContent).toContain('New description');
	expect(slack.textContent).toContain('#new-alerts');
});

test('waits for the key-bearing route load instead of making a cached key actionable', async () => {
	const pending = Promise.withResolvers<void>();
	deliver.mockImplementation(async (name, response) => {
		if (name === 'TeamSettings') await pending.promise;
		return response;
	});
	teams.example.deploymentKey = fixtureKey('example', 1);
	const loaded = vi.fn();
	const navigation = loadTeam('example').then((data) => {
		loaded();
		route.current = data;
	});
	try {
		await vi.waitFor(() => expect(requests('TeamSettings')).toHaveLength(2));
		await setImmediate();
		expect(loaded).not.toHaveBeenCalled();
	} finally {
		pending.resolve();
		await navigation;
	}
	flushSync();
	expect(button('Rotate key')).toBeDefined();
});

test('switching teams discards drafts and does not start recovery for a destroyed settings page', async () => {
	const pending = Promise.withResolvers<void>();
	deliver.mockImplementation(async (name, response) => {
		if (name === 'RotateDeployKey') await pending.promise;
		return response;
	});
	edit('description', 'Unsaved draft');
	click('Create key');
	click('Create key', dialog()!);
	await vi.waitFor(() => expect(requests('RotateDeployKey')).toHaveLength(1));
	route.current = await loadTeam('other');
	flushSync();
	expect(dialog()).toBeNull();
	expect(document.querySelector('textarea')).toBeNull();
	const draft = edit('description', 'Other team draft');
	click('Rotate key');
	pending.resolve();
	await setImmediate();
	expect(requests('CurrentDeployKey')).toHaveLength(0);
	expect(dialog()?.textContent).toContain('Rotate deploy key');
	expect(draft.value).toBe('Other team draft');
});
