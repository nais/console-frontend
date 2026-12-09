import { expect, test, type Page } from '@playwright/test';
import { syntheticScreenshotQueryPlanDocument, queryPlanLog } from '../fixtures/queryPlan.js';

async function mockPlans(page: Page, document?: unknown) {
	await page.route('**/api/loki/api/v1/query_range?*', (route) =>
		route.fulfill({
			json: {
				status: 'success',
				data: {
					resultType: 'streams',
					result: [{ stream: {}, values: [['1796809566000000000', queryPlanLog(document)]] }]
				}
			}
		})
	);
}

test('execution inspection and return work by keyboard at a narrow viewport', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 750 });
	const requests: string[] = [];
	page.on('request', (request) => requests.push(request.url()));
	await mockPlans(page);
	await page.goto('/tests/browser/query-plans.html');
	const view = page.getByRole('button', { name: 'View plan', exact: true });
	await expect(view).toBeVisible();
	const loki = new URL(requests.find((url) => url.includes('/api/loki/'))!);
	expect(loki.searchParams.get('postgres')).toBe('opaque-postgres-id');
	await view.focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('table')).toBeHidden();
	await expect(page.getByRole('group', { name: 'Selected query execution' })).toBeFocused();
	await expect(page.getByRole('button', { name: 'Full SQL', exact: true })).toHaveAttribute(
		'aria-expanded',
		'false'
	);
	const scan = page.getByRole('button', {
		name: 'Inspect Index Scan accounts accounts_pkey',
		exact: true
	});
	await scan.focus();
	await page.keyboard.press('Enter');
	await expect(scan).toBeFocused();
	const inspector = page.getByRole('region', { name: 'Selected step: Index Scan' });
	await expect(inspector).toBeVisible();
	const box = (await inspector.boundingBox())!;
	expect(box.x).toBeGreaterThanOrEqual(0);
	expect(box.x + box.width).toBeLessThanOrEqual(320);
	await page.getByRole('button', { name: 'Close details', exact: true }).click();
	await expect(scan).toBeFocused();
	await page.getByRole('button', { name: 'Back to executions', exact: true }).click();
	await expect(view).toBeFocused();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
	expect(requests.every((url) => new URL(url).origin === new URL(page.url()).origin)).toBe(true);
});

test('diagnostic links reveal the correct branch and measured bars share a node-based scale', async ({
	page
}) => {
	await mockPlans(page, syntheticScreenshotQueryPlanDocument);
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto('/tests/browser/query-plans.html');
	await page.getByRole('button', { name: 'View plan', exact: true }).click();
	const tree = page.getByRole('region', { name: 'Execution plan tree' });
	const initialTreeBox = (await tree.boundingBox())!;
	await expect(page.getByRole('region', { name: 'Selected step: Result' })).toBeVisible();
	const summaries = page.getByRole('group', { name: 'Diagnostic summaries' }).getByRole('button');
	const cards = await summaries.all();
	expect(cards).toHaveLength(3);
	await expect(cards[0]).toHaveAccessibleName('Measured time in Result');
	await expect(tree.getByText('Inclusive time', { exact: true })).toBeVisible();
	const firstCard = (await cards[0].boundingBox())!;
	for (const card of cards) {
		const box = (await card.boundingBox())!;
		expect(box.y).toBeCloseTo(firstCard.y);
		expect(box.height).toBeGreaterThanOrEqual(100);
		expect(box.height).toBeLessThanOrEqual(120);
	}
	const operations = await page.getByRole('button', { name: /^Inspect / }).all();
	expect(operations).toHaveLength(9);
	for (const operation of operations) {
		const box = (await operation.boundingBox())!;
		expect(box.height).toBeLessThanOrEqual(40);
		expect(box.y + box.height).toBeLessThanOrEqual(900);
	}
	await page.getByRole('button', { name: 'Collapse all', exact: true }).click();
	await page.getByRole('button', { name: 'Aggregate: 200× over', exact: true }).click();
	const aggregate = page.getByRole('button', { name: 'Inspect Aggregate', exact: true });
	await expect(aggregate).toBeFocused();
	const inspector = page.getByRole('region', { name: 'Selected step: Aggregate' });
	await expect(inspector).toContainText('20,000');
	const treeBox = (await tree.boundingBox())!;
	const inspectorBox = (await inspector.boundingBox())!;
	expect(inspectorBox.x).toBeGreaterThanOrEqual(treeBox.x + treeBox.width);
	await expect(
		page.getByRole('button', { name: 'Measured time in Result', exact: true })
	).toBeVisible();
	await page.getByRole('button', { name: 'Measured time in Result', exact: true }).click();
	await expect(page.getByRole('region', { name: 'Selected step: Result' })).toContainText('1.1 s');
	await expect(page.getByRole('button', { name: 'Execution timing', exact: true })).toHaveAttribute(
		'aria-expanded',
		'false'
	);
	await page.getByRole('button', { name: 'Close details', exact: true }).click();
	const closedTreeBox = (await tree.boundingBox())!;
	expect(closedTreeBox.x).toBe(initialTreeBox.x);
	expect(closedTreeBox.width).toBe(initialTreeBox.width);
	await page.getByRole('button', { name: 'Measured time in Result', exact: true }).click();
	const selectedTreeBox = (await tree.boundingBox())!;
	expect(selectedTreeBox.x).toBe(initialTreeBox.x);
	expect(selectedTreeBox.width).toBe(initialTreeBox.width);
	await expect(tree).toContainText('1.1 s');
	await page.getByRole('button', { name: 'Expand all', exact: true }).click();
	await expect(page.getByRole('button', { name: /^Inspect / })).toHaveCount(9);
	await page.setViewportSize({ width: 320, height: 750 });
	const mobile = (await page.getByRole('region', { name: 'Selected step: Result' }).boundingBox())!;
	expect(mobile.x).toBeGreaterThanOrEqual(0);
	expect(mobile.x + mobile.width).toBeLessThanOrEqual(320);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('all observations remain available beyond the three primary summaries and select their operation', async ({
	page
}) => {
	await mockPlans(page, syntheticScreenshotQueryPlanDocument);
	await page.goto('/tests/browser/query-plans.html');
	await page.getByRole('button', { name: 'View plan', exact: true }).click();
	const all = page.getByRole('button', { name: /^All observations \(/ });
	await expect(all).toHaveAttribute('aria-expanded', 'false');
	await expect(
		page.getByRole('button', { name: 'Measured time in Aggregate', exact: true })
	).toBeHidden();
	await all.click();
	const secondary = page.getByRole('button', { name: 'Measured time in Aggregate', exact: true });
	await secondary.focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('button', { name: 'Inspect Aggregate', exact: true })).toBeFocused();
	await expect(page.getByRole('region', { name: 'Selected step: Aggregate' })).toContainText(
		'138 ms'
	);
	await expect(
		page
			.getByRole('group', { name: 'Diagnostic summaries' })
			.getByRole('button', { name: 'Aggregate: 200× over', exact: true })
	).toHaveAttribute('aria-pressed', 'true');
});

test('deep plans with long targets remain keyboard-inspectable without widening the page', async ({
	page
}) => {
	const relation =
		'orders_with_a_very_long_relation_name_that_must_wrap_instead_of_widening_the_page';
	let Plan: Record<string, unknown> = {
		'Node Type': 'Future Scan',
		'Relation Name': relation,
		'Actual Loops': 1,
		'Actual Rows': 1,
		'Plan Rows': 1,
		Future: { diagnostic: 'preserved' }
	};
	for (let depth = 0; depth < 40; depth++) Plan = { 'Node Type': 'Result', Plans: [Plan] };
	await mockPlans(page, { 'Query Text': 'SELECT * FROM orders', Plan });
	await page.setViewportSize({ width: 320, height: 750 });
	await page.goto('/tests/browser/query-plans.html');
	await page.getByRole('button', { name: 'View plan', exact: true }).click();
	await page.getByRole('button', { name: 'Expand all', exact: true }).click();
	const leaf = page.getByRole('button', { name: `Inspect Future Scan ${relation}`, exact: true });
	await leaf.focus();
	await page.keyboard.press('Enter');
	await expect(leaf).toBeFocused();
	const inspector = page.getByRole('region', { name: 'Selected step: Future Scan' });
	await expect(inspector).toContainText(relation);
	await inspector.getByRole('button', { name: 'All captured step fields', exact: true }).click();
	await expect(inspector).toContainText('"diagnostic": "preserved"');
	const box = (await inspector.boundingBox())!;
	expect(box.x).toBeGreaterThanOrEqual(0);
	expect(box.x + box.width).toBeLessThanOrEqual(320);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
