import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
	await page.goto('/tests/browser/cel-condition-editor.html');
	await expect(page.locator('.cm-content')).toBeVisible();
	await page.getByRole('textbox', { name: 'CEL condition' }).focus();
});

test('chains resource, field, and operator suggestions without trapping Tab', async ({ page }) => {
	const menu = page.getByRole('listbox');
	const condition = page.locator('input[name="condition"]');
	await page.keyboard.type('reso');
	await expect(menu.getByRole('option', { name: /resource/, selected: true })).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(condition).toHaveValue('resource.');
	await expect(menu.getByRole('option')).toHaveCount(5);

	await page.keyboard.type('en');
	await expect(menu.getByRole('option', { name: /environment/, selected: true })).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(condition).toHaveValue('resource.environment ');
	await expect(menu.getByRole('option')).toHaveCount(3);
	await expect(menu.getByRole('option', { name: /^==/, selected: true })).toBeVisible();
	await expect(menu.getByRole('option', { name: /Is in a list or map/ })).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(condition).toHaveValue('resource.environment == ""');
	await expect(menu.getByRole('option')).toHaveText(['dev', 'prod-gcp']);
	await page.keyboard.press('ArrowDown');
	await expect(menu.getByRole('option', { selected: true })).toHaveText('prod-gcp');
	await page.keyboard.press('Enter');
	await page.keyboard.type('"');
	await expect(condition).toHaveValue('resource.environment == "prod-gcp"');
	await expect(page.locator('.hljs-string')).toHaveText('"prod-gcp"');

	await page.keyboard.type(' && ');
	await page.keyboard.press('Control+Space');
	await expect(menu.getByRole('option', { name: /resource/ })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(menu).toHaveCount(0);
	await page.keyboard.press('Control+Space');
	await expect(menu).toBeVisible();
	await page.keyboard.press('Tab');
	await expect(page.getByRole('button', { name: 'Next field' })).toBeFocused();
});

test('inserts a quoted value after inequality and puts the caret inside it', async ({ page }) => {
	const menu = page.getByRole('listbox');
	const condition = page.locator('input[name="condition"]');
	await page.keyboard.type('resource.kind !');
	await expect(menu.getByRole('option', { name: /^!=/, selected: true })).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(condition).toHaveValue('resource.kind != ""');
	await page.keyboard.press('Control+z');
	await expect(condition).toHaveValue('resource.kind !');
	await page.keyboard.press('Control+Space');
	await expect(menu.getByRole('option', { name: /^!=/, selected: true })).toBeVisible();
	await page.keyboard.press('Enter');
	await page.keyboard.type('application"');
	await expect(condition).toHaveValue('resource.kind != "application"');
});

test('adds a CEL list for in and suggests environment names for its entries', async ({ page }) => {
	const menu = page.getByRole('listbox');
	const condition = page.locator('input[name="condition"]');
	await page.keyboard.type('resource.environment in');
	await expect(
		menu.getByRole('option', { name: /Is in a list or map/, selected: true })
	).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(condition).toHaveValue('resource.environment in [""]');
	await expect(menu.getByRole('option', { name: 'dev', selected: true })).toBeVisible();
	await page.keyboard.press('Enter');
	await page.keyboard.type('", "');
	await expect(menu.getByRole('option', { name: 'prod-gcp' })).toBeVisible();
	await page.keyboard.press('ArrowDown');
	await page.keyboard.press('Enter');
	await page.keyboard.type('"]');
	await expect(condition).toHaveValue('resource.environment in ["dev", "prod-gcp"]');
});

test('uses a map literal instead of quotes for a whole labels-map comparison', async ({ page }) => {
	const menu = page.getByRole('listbox');
	const condition = page.locator('input[name="condition"]');
	await page.keyboard.type('resource.labels ');
	await expect(menu.getByRole('option')).toHaveCount(2);
	await expect(menu.getByRole('option', { name: /^==/, selected: true })).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(condition).toHaveValue('resource.labels == {}');
	await page.keyboard.insertText('"app": "test"');
	await expect(condition).toHaveValue('resource.labels == {"app": "test"}');
});

test('does not duplicate dots, spaces, or operators when completing an existing expression', async ({
	page
}) => {
	const menu = page.getByRole('listbox');
	const condition = page.locator('input[name="condition"]');
	await page.keyboard.insertText('reso.name  == "app"');
	await page.keyboard.press('Home');
	for (let index = 0; index < 4; index++) await page.keyboard.press('ArrowRight');
	await page.keyboard.press('Control+Space');
	await expect(menu.getByRole('option', { name: /resource/, selected: true })).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(menu.getByRole('option', { name: /^name/, selected: true })).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(menu.getByRole('option', { name: /^==/, selected: true })).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(condition).toHaveValue('resource.name  == "app"');
});

test('pairs and matches CEL delimiters, and preserves intentional newlines only', async ({
	page
}) => {
	const editor = page.getByRole('textbox', { name: 'CEL condition' });
	const condition = page.locator('input[name="condition"]');
	await page.keyboard.type('(');
	await expect(condition).toHaveValue('()');
	await expect(editor.locator('.cm-matchingBracket')).toHaveCount(2);
	await page.keyboard.press('Backspace');
	await expect(condition).toHaveValue('');
	await page.keyboard.type('x');
	await page.keyboard.press('Backspace');
	await expect(condition).toHaveValue('');
	await expect(editor.locator('.cm-line')).toHaveCount(1);
	await page.keyboard.type('(');
	await page.keyboard.insertText('resource.name == "("');
	await page.keyboard.type(')');
	await expect(condition).toHaveValue('(resource.name == "(")');
	await expect(editor.locator('.cm-matchingBracket')).toHaveText(['(', ')']);
	await page.keyboard.press('Enter');
	await expect(condition).toHaveValue('(resource.name == "(")\n');
	await page.keyboard.press('Control+z');
	await expect(condition).toHaveValue('(resource.name == "(")');
});
