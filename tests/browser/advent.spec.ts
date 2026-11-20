import { expect, test, type Page } from '@playwright/test';

const fixture = '/tests/browser/advent.html';

async function openFixture(page: Page, query = '') {
	await page.goto(`${fixture}${query}`);
	await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
}

async function expectCloseInsideNote(page: Page) {
	const note = await page.locator('.advent-note').boundingBox();
	const close = await page.getByRole('button', { name: 'Close advent tip' }).boundingBox();
	expect(note).not.toBeNull();
	expect(close).not.toBeNull();
	expect(close!.x).toBeGreaterThanOrEqual(note!.x);
	expect(close!.y).toBeGreaterThanOrEqual(note!.y);
	expect(close!.x + close!.width).toBeLessThanOrEqual(note!.x + note!.width);
	expect(close!.y + close!.height).toBeLessThanOrEqual(note!.y + note!.height);
}

test('flies the gift to the center, opens the lid, then reveals and remembers the note', async ({
	page
}) => {
	await openFixture(page);
	const trigger = page.getByRole('button', { name: 'Open advent calendar day 12', exact: true });
	await trigger.click();
	const dialog = page.getByRole('dialog', { name: 'Advent calendar, December 12', exact: true });
	await expect(dialog).toBeVisible();
	await expect(dialog.getByRole('article')).toHaveCount(0);
	await expect(dialog.getByRole('button', { name: 'Close advent tip' })).toHaveCount(0);
	const flight = await dialog.locator('.travelling-gift').evaluate((element) => {
		const animation = element.getAnimations()[0];
		return animation?.effect instanceof KeyframeEffect
			? animation.effect.getKeyframes().map((frame) => frame.transform)
			: null;
	});
	expect(flight?.[0]).toContain('translate');
	expect(flight?.[0]).not.toBe(flight?.[1]);
	await expect(dialog.locator('.present-lid')).toHaveCSS('visibility', 'hidden');
	await expect(
		dialog.getByRole('heading', { name: 'Network access is only the first gate' })
	).toBeVisible();
	await expect
		.poll(() =>
			page.evaluate(() => JSON.parse(localStorage.getItem('console-advent-opened') ?? '[]'))
		)
		.toContain('2026-12');
	await expectCloseInsideNote(page);
	await page.keyboard.press('Escape');
	await expect(dialog).toHaveCount(0);
	await expect(trigger).toHaveCount(0);
	await expect(page.locator('main')).toBeFocused();
	await page.reload();
	await expect(trigger).toHaveCount(0);
});

test('allows earlier days to reopen, locks future days and restores keyboard focus', async ({
	page
}) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await openFixture(page);
	await expect(
		page.getByRole('button', { name: 'December 13, locked', exact: true })
	).toBeDisabled();
	const door = page.getByRole('button', { name: 'Open December 4:', exact: false });
	await door.focus();
	await page.keyboard.press('Enter');
	const dialog = page.getByRole('dialog', { name: 'Advent calendar, December 4', exact: true });
	await expect(dialog.getByRole('heading', { name: 'Wrap secrets separately' })).toBeVisible();
	const close = dialog.getByRole('button', { name: 'Close advent tip' });
	await expect(close).toBeFocused();
	await page.keyboard.press('Shift+Tab');
	await expect(dialog.getByRole('link', { name: 'View the advent calendar' })).toBeFocused();
	await page.keyboard.press('Tab');
	await expect(close).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(door).toBeFocused();
	await expect(door).toContainText('Open again');
	await door.click();
	await expect(dialog.getByRole('heading', { name: 'Wrap secrets separately' })).toBeVisible();
});

test('a valid day override previews outside December and the holiday pause skips animations', async ({
	page
}) => {
	await openFixture(page, `?date=2026-11-12&path=${encodeURIComponent('/advent?day=24')}&paused`);
	await page.getByRole('button', { name: 'Open advent calendar day 24', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Advent calendar, December 24', exact: true });
	await expect(
		dialog.getByRole('heading', { name: 'Give your future self a recovery plan' })
	).toBeVisible();
	await expect(dialog.getByRole('link', { name: 'View the advent calendar' })).toHaveAttribute(
		'href',
		'/advent?day=24'
	);
	expect(await dialog.evaluate((node) => node.getAnimations({ subtree: true }).length)).toBe(0);
});

test('invalid overrides do not enable a gift or unlock the calendar outside December', async ({
	page
}) => {
	await openFixture(page, `?date=2026-11-12&path=${encodeURIComponent('/advent?day=25')}`);
	await expect(
		page.getByRole('button', { name: 'Open advent calendar day', exact: false })
	).toHaveCount(0);
	await expect(page.locator('.advent-door:disabled')).toHaveCount(24);
});

test('closing during the flight cancels the reveal without marking the gift read', async ({
	page
}) => {
	await openFixture(page);
	const trigger = page.getByRole('button', { name: 'Open advent calendar day 12', exact: true });
	await trigger.click();
	await page.keyboard.press('Escape');
	await expect(page.getByRole('dialog')).toHaveCount(0);
	await expect(trigger).toBeVisible();
	await expect(trigger).toBeFocused();
	expect(await page.evaluate(() => localStorage.getItem('console-advent-opened'))).toBeNull();
});

test('the mobile dark-mode note fits, remains scrollable and skips reduced-motion animations', async ({
	page
}) => {
	await page.setViewportSize({ width: 375, height: 667 });
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await openFixture(page, '?dark');
	await page.getByRole('button', { name: 'Open advent calendar day 12', exact: true }).click();
	const dialog = page.getByRole('dialog', { name: 'Advent calendar, December 12', exact: true });
	const note = dialog.getByRole('article');
	await expect(note).toBeVisible();
	await expectCloseInsideNote(page);
	expect(await dialog.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(
		0
	);
	const bounds = await note.boundingBox();
	expect(bounds!.x).toBeGreaterThanOrEqual(0);
	expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(375);
	expect(bounds!.y).toBeGreaterThanOrEqual(0);
	expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(667);
	expect(
		await page.evaluate(
			() => document.documentElement.scrollWidth <= document.documentElement.clientWidth
		)
	).toBe(true);
	await dialog.getByRole('button', { name: 'Close advent tip' }).click();
	await expect(dialog).toHaveCount(0);
});

test('the close button travels with the note throughout its floating animation', async ({
	page
}) => {
	await page.addInitScript(() => {
		const animate = Element.prototype.animate;
		Element.prototype.animate = function (keyframes, options) {
			const animation = animate.call(this, keyframes, options);
			if (this.classList.contains('advent-note')) animation.pause();
			return animation;
		};
	});
	await openFixture(page);
	await page.getByRole('button', { name: 'Open advent calendar day 12', exact: true }).click();
	const note = page.getByRole('article');
	await expect(note).toBeVisible();
	await expect(note.getByRole('button', { name: 'Close advent tip' })).toBeVisible();
	await expect
		.poll(() =>
			note.evaluate((node) =>
				node.getAnimations().some((animation) => animation.playState === 'paused')
			)
		)
		.toBe(true);
	for (const time of [0, 325, 650]) {
		await note.evaluate((node, time) => {
			node.getAnimations()[0].currentTime = time;
		}, time);
		await expectCloseInsideNote(page);
	}
	await page.getByRole('button', { name: 'Close advent tip' }).click();
	await expect(page.getByRole('dialog')).toHaveCount(0);
});

for (const viewport of [
	{ width: 1440, height: 1000 },
	{ width: 375, height: 400 }
]) {
	test(`keeps the close button inside the note at ${viewport.width}x${viewport.height}`, async ({
		page
	}) => {
		await page.setViewportSize(viewport);
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await openFixture(page);
		await page.getByRole('button', { name: 'Open advent calendar day 12', exact: true }).click();
		await expect(page.getByRole('article')).toBeVisible();
		await expectCloseInsideNote(page);
		await page.getByRole('button', { name: 'Close advent tip' }).click();
		await expect(page.getByRole('dialog')).toHaveCount(0);
	});
}
