import { flushSync, mount, tick, unmount } from 'svelte';
import { queryPlanDocument, queryPlanLog } from '../../../../tests/fixtures/queryPlan.js';
import { fetchLogPage, type LogPage } from '#lib/domain/logs/loki.js';
import PostgresQueryPlans from './PostgresQueryPlans.svelte';

vi.mock('#lib/domain/logs/loki.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/domain/logs/loki.js')>()),
	fetchLogPage: vi.fn()
}));

let component: ReturnType<typeof PostgresQueryPlans> | undefined;
const entry = { timestamp: '1796809566000000000', message: queryPlanLog(), labels: {} };
const writeText = vi.fn();
let clipboard: PropertyDescriptor | undefined;

beforeEach(() => {
	vi.resetAllMocks();
	clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
	Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
	writeText.mockResolvedValue(undefined);
	vi.mocked(fetchLogPage).mockResolvedValue({ entries: [entry], warnings: [] });
});

afterEach(async () => {
	if (component) await unmount(component);
	component = undefined;
	document.body.replaceChildren();
	if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
	else Reflect.deleteProperty(navigator, 'clipboard');
});

async function renderPage(autoExplain = true) {
	component = mount(PostgresQueryPlans, {
		target: document.body,
		props: {
			team: 'team',
			environment: 'dev-gcp',
			tenant: 'nav',
			name: 'database',
			postgresId: 'opaque-postgres-id',
			autoExplain
		}
	});
	flushSync();
	await vi.waitFor(() => expect(document.body.textContent).not.toContain('Loading query plans...'));
}

function button(text: string) {
	const element = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
		(item) => item.textContent?.replace(/\s+/g, ' ').trim() === text
	);
	if (!element) throw new Error(`Missing button: ${text}`);
	return element;
}

test('opens a focused execution inspector and returns to the preserved list without raw-data viewers', async () => {
	await renderPage();
	expect(fetchLogPage).toHaveBeenCalledWith(
		expect.objectContaining({
			postgresId: 'opaque-postgres-id',
			limit: 50,
			query: expect.stringContaining('"message"\\s*:\\s*"duration:'),
			signal: expect.any(AbortSignal)
		})
	);
	expect(document.body.textContent).toContain(queryPlanDocument['Query Text']);
	expect(document.body.textContent).not.toContain('Execution steps');
	button('View plan').click();
	flushSync();
	expect(document.querySelector('table')).toBeNull();
	expect(document.body.textContent).toContain('1.5 s');
	expect(document.body.textContent).toContain('Hash Join');
	expect(document.body.textContent).not.toContain('Actual Startup Time');
	const scan = document.querySelector<HTMLButtonElement>(
		'button[aria-label="Inspect Index Scan accounts accounts_pkey"]'
	);
	if (!scan) throw new Error('Missing Index Scan step.');
	scan.click();
	flushSync();
	expect(document.body.textContent).toContain('Selected step: Index Scan');
	expect(button('Copy plan as JSON')).toBeDefined();
	expect(document.body.textContent).not.toContain('Raw execution data');
	expect(document.body.textContent).not.toContain('Original log');
	button('Back to executions').click();
	await tick();
	expect(document.body.textContent).not.toContain('Execution steps');
	expect(document.querySelector('table')).not.toBeNull();
	expect(document.body.textContent).toContain('1.5 s');
	expect(document.activeElement).toBe(button('View plan'));
});

test('keeps historical plans available when logging is configured off and shows parsing errors', async () => {
	vi.mocked(fetchLogPage).mockResolvedValue({
		entries: [{ ...entry, message: '{"logger":"postgres","record":' }],
		warnings: ['Log results are limited.']
	});
	await renderPage(false);
	expect(document.body.textContent).toContain('configured off');
	expect(document.body.textContent).toContain('Log results are limited.');
	button('View log').click();
	flushSync();
	expect(document.body.textContent).toContain('may have been truncated');
	button('Copy original log').click();
	await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('{"logger":"postgres","record":'));
	await vi.waitFor(() => expect(button('Copied!')).toBeDefined());
});

test('copies the original plan document and reports clipboard failure and successful retry', async () => {
	const document = {
		...queryPlanDocument,
		'Execution Time': 1500.845,
		Future: { preserved: true }
	};
	vi.mocked(fetchLogPage).mockResolvedValue({
		entries: [{ ...entry, message: queryPlanLog(document) }],
		warnings: []
	});
	await renderPage();
	button('View plan').click();
	flushSync();
	writeText.mockRejectedValueOnce(new Error('denied'));
	button('Copy plan as JSON').click();
	await vi.waitFor(() =>
		expect(globalThis.document.querySelector('[role="alert"]')?.textContent).toContain(
			'Could not copy'
		)
	);
	button('Copy plan as JSON').click();
	await vi.waitFor(() => expect(button('Copied!')).toBeDefined());
	expect(JSON.parse(writeText.mock.calls[1][0])).toEqual(document);
	expect(writeText.mock.calls[1][0]).toContain('\n  "Query Text":');
	expect(globalThis.document.querySelector('[role="alert"]')).toBeNull();
});

test('paginates within a fixed range and clears old results when the time period changes', async () => {
	vi.mocked(fetchLogPage)
		.mockResolvedValueOnce({ entries: [entry], warnings: [], nextEnd: entry.timestamp })
		.mockResolvedValueOnce({
			entries: [{ ...entry, timestamp: '1796809565000000000' }],
			warnings: []
		})
		.mockResolvedValueOnce({ entries: [], warnings: [] });
	await renderPage();
	const firstRequest = vi.mocked(fetchLogPage).mock.calls[0][0];
	button('Load older plans').click();
	flushSync();
	await vi.waitFor(() => expect(fetchLogPage).toHaveBeenCalledTimes(2));
	flushSync();
	expect(vi.mocked(fetchLogPage).mock.calls[1][0]).toMatchObject({
		start: firstRequest.start,
		end: entry.timestamp,
		postgresId: 'opaque-postgres-id'
	});
	await vi.waitFor(() => {
		flushSync();
		expect(document.querySelectorAll('tbody tr')).toHaveLength(2);
	});
	const select = document.querySelector('select')!;
	select.value = '60';
	select.dispatchEvent(new Event('change', { bubbles: true }));
	flushSync();
	await vi.waitFor(() => expect(document.body.textContent).toContain('No query plans found'));
	expect(document.body.textContent).not.toContain(queryPlanDocument['Query Text']);
	const request = vi.mocked(fetchLogPage).mock.calls[2][0];
	expect(BigInt(request.end) - BigInt(request.start)).toBe(3_600_000_000_000n);
});

test('aborts stale requests and surfaces failures without claiming an empty result', async () => {
	let resolveOld: ((page: LogPage) => void) | undefined;
	vi.mocked(fetchLogPage)
		.mockImplementationOnce(() => new Promise((resolve) => (resolveOld = resolve)))
		.mockRejectedValueOnce(new Error('Access denied.'));
	component = mount(PostgresQueryPlans, {
		target: document.body,
		props: {
			team: 'team',
			environment: 'dev',
			tenant: 'nav',
			name: 'db',
			postgresId: 'id',
			autoExplain: true
		}
	});
	flushSync();
	const oldRequest = vi.mocked(fetchLogPage).mock.calls[0][0];
	const select = document.querySelector('select')!;
	select.value = '60';
	select.dispatchEvent(new Event('change', { bubbles: true }));
	flushSync();
	await vi.waitFor(() => expect(document.body.textContent).toContain('Access denied.'));
	expect(oldRequest.signal?.aborted).toBe(true);
	resolveOld?.({ entries: [entry], warnings: [] });
	await Promise.resolve();
	flushSync();
	expect(document.body.textContent).not.toContain(queryPlanDocument['Query Text']);
	expect(document.body.textContent).not.toContain('No query plans found');
});
