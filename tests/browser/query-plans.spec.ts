import { expect, test } from '@playwright/test';
import { queryPlanLog } from '../fixtures/queryPlan.js';

test('query plans and nested steps work by keyboard without overflowing a narrow viewport', async ({
	page
}) => {
	await page.setViewportSize({ width: 320, height: 640 });
	const requests: string[] = [];
	page.on('request', (request) => requests.push(request.url()));
	await page.route('**/api/loki/api/v1/query_range?*', (route) =>
		route.fulfill({
			json: {
				status: 'success',
				data: {
					resultType: 'streams',
					result: [
						{
							stream: {},
							values: [['1796809566000000000', queryPlanLog()]]
						}
					]
				}
			}
		})
	);
	await page.goto('/tests/browser/query-plans.html');
	const view = page.getByRole('button', { name: 'View plan', exact: true });
	await expect(view).toBeVisible();
	const loki = new URL(requests.find((url) => url.includes('/api/loki/'))!);
	expect(loki.searchParams.get('postgres')).toBe('opaque-postgres-id');
	await view.focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('heading', { name: 'Execution steps' })).toBeVisible();
	const scan = page.getByRole('button', { name: 'Index Scan accounts accounts_pkey' });
	await scan.focus();
	await page.keyboard.press('Enter');
	await expect(scan).toHaveAttribute('aria-expanded', 'true');
	await expect(page.getByText('Index', { exact: true })).toBeVisible();
	const layout = await page.evaluate(() => ({
		width: document.documentElement.scrollWidth,
		overflow: [...document.querySelectorAll('body *')]
			.filter((element) => element.getBoundingClientRect().right > window.innerWidth)
			.slice(0, 10)
			.map((element) => ({
				element: element.tagName,
				class: element.className,
				right: element.getBoundingClientRect().right
			}))
	}));
	expect(layout.width, JSON.stringify(layout.overflow)).toBeLessThanOrEqual(320);
	await page.getByRole('button', { name: 'Hide', exact: true }).click();
	await expect(page.getByRole('heading', { name: 'Execution steps' })).toBeHidden();
	expect(requests.every((url) => new URL(url).origin === 'http://127.0.0.1:4175')).toBe(true);
});
