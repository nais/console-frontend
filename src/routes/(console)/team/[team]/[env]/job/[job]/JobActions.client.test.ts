import { cache } from '$houdini';
import { flushSync, mount, unmount } from 'svelte';
import { onTestFinished, vi } from 'vitest';
import JobActionsFixture from './JobActionsFixture.svelte';

vi.mock('$app/env', () => ({ browser: true, dev: false }));
vi.mock('$app/environment', () => ({ browser: true, building: false }));
vi.mock('$app/navigation', () => ({ afterNavigate: vi.fn() }));
vi.mock('$app/state', () => ({
	page: { params: { team: 'team', env: 'dev', job: 'job' }, state: {} }
}));
vi.mock('#lib/ui/PageModal.svelte', () => ({ pageModalClick: vi.fn() }));
vi.mock('#lib/domain/resources/Manifest.svelte', () => ({ default: vi.fn() }));
vi.mock('./env/+page.svelte', () => ({ default: vi.fn() }));
vi.mock('$houdini', async (importOriginal) => {
	const houdini = await importOriginal<typeof import('$houdini')>();
	return {
		...houdini,
		graphql: (document: string) => {
			if (document.includes('mutation TriggerJobFromActions')) {
				return new houdini.TriggerJobFromActionsStore();
			}
			throw new Error('Unexpected job action document');
		}
	};
});

const network = vi.fn<typeof fetch>();
const runName = 'job-test-run';
const success = `Successfully triggered run "${runName}".`;
const unconfirmed =
	'Unable to confirm the trigger. The run may have started. Check the job run list before trying again.';
const lookupError = { message: 'Job lookup failed.', path: ['triggerJob', 'job'] };
const run = {
	__typename: 'JobRun',
	id: 'test-run-id',
	name: runName,
	startTime: null,
	completionTime: null,
	duration: 0,
	instances: { pageInfo: { totalCount: 0 } },
	status: { message: 'Pending', state: 'PENDING' },
	trigger: { type: 'MANUAL', actor: 'user' }
};

function button(name: string) {
	const match = [...document.querySelectorAll('button')].find(
		(button) => button.textContent?.trim() === name
	);
	if (!match) throw new Error(`Missing button: ${name}`);
	return match;
}

async function triggerMenuItem() {
	button('Actions').click();
	return vi.waitFor(() => {
		const item = [...document.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]')].find(
			(item) => item.textContent?.trim() === 'Trigger run'
		);
		if (!item) throw new Error('Missing Trigger run item');
		return item;
	});
}

function openDialog() {
	return document.querySelector<HTMLElement>('[role="dialog"][data-state="open"]');
}

async function openTrigger() {
	const component = mount(JobActionsFixture, { target: document.body });
	onTestFinished(() => unmount(component));
	flushSync();
	(await triggerMenuItem()).click();
	const input = await vi.waitFor(() => {
		const input = openDialog()?.querySelector('input');
		if (!input) throw new Error('Missing run name input');
		return input;
	});
	input.value = runName;
	input.dispatchEvent(new Event('input', { bubbles: true }));
	flushSync();
	return button('Confirm');
}

async function expectOutcome(message: string) {
	await vi.waitFor(() => {
		expect(openDialog()?.querySelector('[aria-live="polite"]')?.textContent?.trim()).toBe(message);
		expect(button('Close').disabled).toBe(false);
	});
	expect(network).toHaveBeenCalledOnce();
}

beforeEach(() => {
	vi.stubGlobal('fetch', network);
});

afterEach(() => {
	cache.reset();
	network.mockReset();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

test.each([
	{ case: 'null jobRun', payload: { jobRun: null } },
	{ case: 'missing jobRun', payload: {} },
	{ case: 'different run name', payload: { jobRun: { ...run, name: 'another-run' } } }
])('does not confirm a trigger with $case', async ({ payload }) => {
	network.mockResolvedValueOnce(Response.json({ data: { triggerJob: { job: null, ...payload } } }));
	(await openTrigger()).click();
	await expectOutcome(unconfirmed);
});

test('does not forward contradictory retry advice for an unconfirmed trigger', async () => {
	const message = 'An internal error occurred. Please try again.';
	network.mockResolvedValueOnce(
		Response.json({ data: null, errors: [{ message, path: ['triggerJob'] }] })
	);
	(await openTrigger()).click();
	await expectOutcome(unconfirmed);
});

test.each([{ path: lookupError.path }, { path: [...lookupError.path, 'id'] }])(
	'confirms creation when only the job lookup failed at $path',
	async ({ path }) => {
		network.mockResolvedValueOnce(
			Response.json({
				data: { triggerJob: { job: null, jobRun: run } },
				errors: [{ ...lookupError, path }]
			})
		);
		(await openTrigger()).click();
		await expectOutcome(`${success} Job details could not be refreshed.`);
	}
);

test.each([
	{ case: 'the run subtree', path: ['triggerJob', 'jobRun', 'startTime'] },
	{ case: 'the mutation root', path: ['triggerJob'] },
	{ case: 'an unrelated field', path: ['otherMutation', 'job'] },
	{ case: 'an unspecified field', path: undefined }
])('does not confirm creation when the response also has an error at $case', async ({ path }) => {
	network.mockResolvedValueOnce(
		Response.json({
			data: { triggerJob: { job: null, jobRun: run } },
			errors: [lookupError, { message: 'Another error.', path }]
		})
	);
	(await openTrigger()).click();
	await expectOutcome(unconfirmed);
});

test('shows an explicit GraphQL validation rejection without write uncertainty', async () => {
	const message = 'The trigger request failed validation.';
	network.mockResolvedValueOnce(
		Response.json(
			{ errors: [{ message, extensions: { code: 'GRAPHQL_VALIDATION_FAILED' } }] },
			{ status: 422 }
		)
	);
	(await openTrigger()).click();
	await expectOutcome(message);
	expect(document.body.textContent).not.toContain(unconfirmed);
});

test('reports uncertainty and leaves pending state when the request rejects', async () => {
	vi.spyOn(console, 'error').mockImplementation(() => {});
	network.mockRejectedValueOnce(new Error('Network unavailable'));
	(await openTrigger()).click();
	await expectOutcome(unconfirmed);
});

test('confirms the created run without a refresh warning for an ordinary success', async () => {
	network.mockResolvedValueOnce(
		Response.json({ data: { triggerJob: { job: null, jobRun: run } } })
	);
	(await openTrigger()).click();
	await expectOutcome(success);
});

test('blocks duplicate submissions and reopening the trigger dialog while pending', async () => {
	const response = Promise.withResolvers<Response>();
	network.mockReturnValueOnce(response.promise);
	const confirm = await openTrigger();
	confirm.click();
	confirm.click();
	await vi.waitFor(() => {
		expect(button('Confirm').disabled).toBe(true);
		expect(network).toHaveBeenCalledOnce();
	});
	expect(document.body.textContent).not.toContain(success);
	expect(JSON.parse(String(network.mock.calls[0]?.[1]?.body))).toMatchObject({
		operationName: 'TriggerJobFromActions',
		variables: { teamSlug: 'team', environment: 'dev', jobName: 'job', runName }
	});
	openDialog()?.dispatchEvent(
		new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
	);
	await vi.waitFor(() => expect(openDialog()).toBeNull());

	const item = await triggerMenuItem();
	expect(item.disabled).toBe(true);
	item.click();
	flushSync();
	expect(openDialog()).toBeNull();
	expect(network).toHaveBeenCalledOnce();

	response.resolve(Response.json({ data: { triggerJob: { job: null, jobRun: run } } }));
	await vi.waitFor(() => expect(item.disabled).toBe(false));
	expect(network).toHaveBeenCalledOnce();
});
