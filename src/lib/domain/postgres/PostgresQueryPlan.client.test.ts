import { flushSync, mount, tick, unmount } from 'svelte';
import {
	syntheticScreenshotQueryPlanDocument,
	queryPlanDocument,
	queryPlanLog
} from '../../../../tests/fixtures/queryPlan.js';
import { parseQueryPlan } from './queryPlans.js';
import PostgresQueryPlan from './PostgresQueryPlan.svelte';

let component: ReturnType<typeof PostgresQueryPlan> | undefined;

afterEach(async () => {
	if (component) await unmount(component);
	component = undefined;
	document.body.replaceChildren();
});

function renderPlan(document: unknown = queryPlanDocument) {
	const result = parseQueryPlan(queryPlanLog(document));
	if (!result.plan) throw new Error(result.error);
	component = mount(PostgresQueryPlan, {
		target: globalThis.document.body,
		props: { plan: result.plan }
	});
	flushSync();
}

function button(name: string) {
	const element = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
		(item) => item.getAttribute('aria-label') === name || item.textContent?.trim() === name
	);
	if (!element) throw new Error(`Missing button: ${name}`);
	return element;
}

test('keeps SQL folded, does not invent observations, and opens and closes contextual details', () => {
	renderPlan();
	expect(button('Full SQL').getAttribute('aria-expanded')).toBe('false');
	expect(document.body.textContent).toContain('No observations matched');
	expect(document.body.textContent).toContain('Per-step timing was not recorded');
	expect(document.body.textContent).not.toContain('Selected step:');
	const scan = button('Inspect Index Scan accounts accounts_pkey');
	scan.click();
	flushSync();
	expect(scan.getAttribute('aria-pressed')).toBe('true');
	expect(document.body.textContent).toContain('Selected step: Index Scan');
	expect(document.body.textContent).toContain('accounts_pkey');
	button('Close details').click();
	flushSync();
	expect(document.body.textContent).not.toContain('Selected step:');
	expect(document.activeElement).toBe(scan);
});

test('finding navigation expands ancestors and focuses the exact step despite repeated operation names', async () => {
	renderPlan(syntheticScreenshotQueryPlanDocument);
	expect(button('Inspect Result').getAttribute('aria-pressed')).toBe('true');
	expect(
		document.querySelector('[aria-label="Diagnostic summaries"]')?.querySelectorAll('button')
	).toHaveLength(3);
	expect(document.querySelectorAll('[data-plan-node]')).toHaveLength(9);
	for (const section of ['Execution timing', 'Rows', 'All captured step fields']) {
		expect(button(section).getAttribute('aria-expanded')).toBe('false');
	}
	button('Collapse all').click();
	flushSync();
	expect(document.querySelector('[aria-label="Inspect Aggregate"]')).toBeNull();
	button('Aggregate: 200× over').click();
	await tick();
	flushSync();
	const aggregate = button('Inspect Aggregate');
	expect(aggregate.getAttribute('aria-pressed')).toBe('true');
	expect(document.activeElement).toBe(aggregate);
	expect(document.body.textContent).toContain('Selected step: Aggregate');
	button('Collapse input steps for Sort').click();
	flushSync();
	expect(document.body.textContent).toContain('Selected step: Sort');
	button('Expand all').click();
	flushSync();
	expect(button('Inspect CTE Scan recent')).toBeDefined();
});

test('retains zeros and unknown fields in the structured and raw step inspection', () => {
	renderPlan({
		'Query Text': 'SELECT 1 WHERE false',
		Plan: {
			'Node Type': 'Future Scan',
			'Plan Rows': 0,
			'Actual Rows': 0,
			'Actual Loops': 1,
			'Actual Total Time': 0,
			'Shared Hit Blocks': 0,
			Future: { meaning: 42 }
		}
	});
	button('Inspect Future Scan').click();
	flushSync();
	expect(document.body.textContent).toContain('0 ms');
	expect(document.body.textContent).toContain('Shared buffer hits');
	expect(document.body.textContent).not.toContain('No rows returned');
	button('All captured step fields').click();
	flushSync();
	expect(document.body.textContent).toContain('"meaning": 42');
});

test('highlights SQL in the preview and expanded view without interpreting SQL strings as HTML', () => {
	const sql = "SELECT '<img src=x onerror=alert(1)>', 42 -- comment";
	renderPlan({ 'Query Text': sql, Plan: { 'Node Type': 'Result' } });
	const preview = document.querySelector('.sql-preview')!;
	expect(preview.textContent).toBe(sql);
	expect(preview.querySelector('.hljs-keyword')?.textContent).toBe('SELECT');
	expect(preview.querySelector('.hljs-string')?.textContent).toContain('<img src=x');
	expect(preview.querySelector('img')).toBeNull();
	button('Full SQL').click();
	flushSync();
	const expanded = document.querySelector('.sql-expanded pre')!;
	expect(expanded.textContent).toBe(sql);
	expect(expanded.querySelector('.hljs-number')?.textContent).toBe('42');
	expect(expanded.querySelector('img')).toBeNull();
});
