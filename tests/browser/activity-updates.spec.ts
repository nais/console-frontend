import { expect, test } from '@playwright/test';

test('long update paths and complete values fit a narrow viewport', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 900 });
	await page.goto('/tests/browser/activity-updates.html');
	await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');

	for (const name of ['Application update', 'Job update']) {
		const section = page.getByRole('region', { name, exact: true });
		const toggle = section.getByRole('button', { name: 'Updated fields' });
		await toggle.focus();
		await page.keyboard.press('Enter');
		await expect(toggle).toHaveAttribute('aria-expanded', 'true');
		const fields = section.locator('.field-changes');
		const link = fields.getByRole('link');
		await expect(link).toHaveAccessibleName(
			'https://github.com/nais/example/actions/runs/40493872228'
		);
		await expect(fields.getByText('naiserator.nais.io/finalizer', { exact: true })).toBeVisible();
		await expect(fields.getByText('Empty string', { exact: true })).toBeVisible();
		await expect(fields.getByText('Before', { exact: true })).toHaveCount(2);
		await expect(fields.getByText('After', { exact: true })).toHaveCount(2);

		const imageChange = fields.locator('.field-change').filter({
			has: page.getByText('spec.image', { exact: true })
		});
		const values = imageChange.locator('dd dd');
		await expect(values.nth(0)).toHaveText(
			`europe-north1-docker.pkg.dev/nais-management-233d/repr/representasjon-fullmakt-ui:2026.12.01-07.21-a5aa815@sha256:${'a'.repeat(64)}`
		);
		await expect(values.nth(1)).toHaveText(
			`europe-north1-docker.pkg.dev/nais-management-233d/repr/representasjon-fullmakt-ui:2026.12.01-07.27-ad4ef25@sha256:${'b'.repeat(64)}`
		);
		const before = await values.nth(0).boundingBox();
		const after = await values.nth(1).boundingBox();
		if (!before || !after) throw new Error('Image change values are not rendered');
		expect(after.y).toBeGreaterThanOrEqual(before.y + before.height);

		for (const element of await fields.locator('dt, dd').all()) {
			const fits = await element.evaluate((node) => {
				const box = node.getBoundingClientRect();
				return (
					box.left >= 0 &&
					box.right <= window.innerWidth &&
					node.scrollWidth <= node.clientWidth + 1
				);
			});
			expect(fits).toBe(true);
		}
		const multiline = fields.locator('code').filter({ hasText: 'nais deploy:' });
		expect(await multiline.textContent()).toBe(
			'nais deploy:\ncommit f5bc049cbd\nworkflow completed'
		);
		await expect(multiline.locator('..')).toHaveCSS('white-space', 'pre-wrap');
		await toggle.focus();
		await page.keyboard.press('Enter');
		await expect(fields).not.toBeVisible();
	}
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
		true
	);
});
