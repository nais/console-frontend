import { expect, test } from '@playwright/test';

test('remembers whether holiday animations are paused across reloads', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'no-preference' });
	await page.goto('/tests/browser/page-header.html?holiday');
	const settings = page.getByRole('button', { name: 'User settings' });
	const bulb = page.locator('.holiday-lights .bulb').first();
	const snow = page.locator('.holiday-snow');

	await settings.click();
	await page.getByRole('menuitem', { name: 'Pause holiday animations' }).click();
	await expect(bulb).toHaveCSS('animation-play-state', 'paused');
	await expect(snow).toBeHidden();

	await page.reload();
	await expect(bulb).toHaveCSS('animation-play-state', 'paused');
	await expect(snow).toBeHidden();
	await settings.click();
	await page.getByRole('menuitem', { name: 'Resume holiday animations' }).click();
	await expect(bulb).toHaveCSS('animation-play-state', 'running');
	await expect(snow).toBeVisible();

	await page.reload();
	await expect(bulb).toHaveCSS('animation-play-state', 'running');
	await expect(snow).toBeVisible();
});

test('remembers the Christmas theme setting across reloads', async ({ page }) => {
	await page.goto('/tests/browser/page-header.html?holiday');
	const settings = page.getByRole('button', { name: 'User settings' });
	const christmasTheme = page.getByRole('menuitemcheckbox', { name: 'Christmas theme' });
	const decorations = page.locator('.holiday-snow, .holiday-lights, .brand-link svg image');

	await expect(decorations).toHaveCount(3);
	await settings.click();
	await expect(christmasTheme).toBeChecked();
	await christmasTheme.click();
	await expect(christmasTheme).not.toBeChecked();
	await expect(decorations).toHaveCount(0);

	await page.reload();
	await expect(settings).toBeVisible();
	await expect(decorations).toHaveCount(0);
	await settings.click();
	await expect(christmasTheme).not.toBeChecked();
	await christmasTheme.click();
	await expect(decorations).toHaveCount(3);

	await page.reload();
	await expect(decorations).toHaveCount(3);
});

for (const width of [320, 1280]) {
	test(`keeps the Christmas lights clear of the content at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/tests/browser/page-header.html?holiday');
		const strip = page.locator('.seasonal-lights');
		await expect(strip).toBeVisible();
		await expect(strip).toHaveCSS('overflow', 'clip');
		const bounds = await strip.boundingBox();
		const main = await page.getByRole('main').boundingBox();
		if (!bounds || !main) throw new Error('Missing Christmas lights or main content bounds');
		expect(bounds.y + bounds.height).toBeLessThanOrEqual(main.y);

		if (width === 1280) {
			const header = await page.getByRole('banner').boundingBox();
			const sidebar = await page
				.getByRole('complementary', { name: 'Team navigation' })
				.boundingBox();
			if (!header || !sidebar) throw new Error('Missing header or sidebar bounds');
			expect(sidebar.y).toBeCloseTo(header.y + header.height);
			expect(bounds.x).toBeCloseTo(sidebar.x + sidebar.width);
			expect(bounds.y).toBeCloseTo(sidebar.y);
		}
	});
}

for (const width of [320, 1600, 1601]) {
	test(`external tools remain accessible at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/tests/browser/page-header.html');
		await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
		const header = page.locator('.sh-topnav');
		const opener = header.getByRole('button', { name: 'External tools' });
		const links = [
			{ name: 'Docs', href: 'https://docs.nais.io' },
			{ name: 'APM', href: 'https://grafana.nav.cloud.nais.io/a/nais-apm-app/services' },
			{ name: 'Grafana', href: 'https://grafana.nav.cloud.nais.io' }
		];

		if (width <= 1600) {
			await expect(opener).toBeVisible();
			await expect(header.getByRole('link', { name: 'APM', exact: true })).not.toBeVisible();
			await opener.focus();
			await page.keyboard.press('ArrowDown');
			const menu = page.getByRole('menu');
			await expect(menu.getByRole('menuitem', { name: 'Docs', exact: true })).toBeFocused();
			for (const { name, href } of links) {
				const link = menu.getByRole('menuitem', { name, exact: true });
				await expect(link).toBeVisible();
				await expect(link).toHaveAttribute('href', href);
				await expect(link).toHaveAttribute('target', '_blank');
				await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
			}
			await page.keyboard.press('ArrowDown');
			await expect(menu.getByRole('menuitem', { name: 'APM', exact: true })).toBeFocused();
			await page
				.context()
				.route('https://grafana.nav.cloud.nais.io/**', (route) =>
					route.fulfill({ contentType: 'text/html', body: '<title>APM</title>' })
				);
			const popup = page.waitForEvent('popup');
			await page.keyboard.press('Enter');
			const apm = await popup;
			await expect(apm).toHaveURL(links[1].href);
			await apm.close();
			await expect(menu).not.toBeVisible();
			await expect(opener).toBeFocused();
			await opener.click();
			await expect(menu).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(menu).not.toBeVisible();
			await expect(opener).toBeFocused();
		} else {
			await expect(opener).not.toBeVisible();
			for (const { name, href } of links) {
				const link = header.getByRole('link', { name, exact: true });
				await expect(link).toBeVisible();
				await expect(link).toHaveAttribute('href', href);
			}
		}

		expect(
			await header.evaluate((element) => {
				const bounds = element.getBoundingClientRect();
				return [...element.querySelectorAll('button, a')].every((control) => {
					const box = control.getBoundingClientRect();
					return box.width === 0 || (box.left >= bounds.left && box.right <= bounds.right);
				});
			})
		).toBe(true);
	});
}
