import { vi } from 'vitest';
import { holidayPreview } from './holidayPreview.svelte.js';

const environment = vi.hoisted(() => ({ browser: true, dev: true }));
vi.mock('$app/env', () => environment);

const storageKey = 'console-holiday-preview';

beforeEach(() => {
	environment.browser = true;
	environment.dev = true;
	holidayPreview.enabled = false;
	localStorage.removeItem(storageKey);
});

afterEach(() => {
	vi.restoreAllMocks();
	localStorage.removeItem(storageKey);
});

test('saves the preview when holiday=1 is present', () => {
	holidayPreview.sync('1');

	expect(localStorage.getItem(storageKey)).toBe('1');
	expect(holidayPreview.isActive(false)).toBe(true);
});

test('restores a saved preview on navigation and a new page session without the parameter', () => {
	holidayPreview.sync('1');
	holidayPreview.sync(null);
	expect(holidayPreview.isActive(false)).toBe(true);

	holidayPreview.enabled = false;
	holidayPreview.sync(null);
	expect(holidayPreview.isActive(false)).toBe(true);
});

test('clears the preview with holiday=0 without disabling the actual holiday season', () => {
	holidayPreview.sync('1');
	holidayPreview.sync('0');
	holidayPreview.sync(null);

	expect(localStorage.getItem(storageKey)).toBeNull();
	expect(holidayPreview.isActive(false)).toBe(false);
	expect(holidayPreview.isActive(true)).toBe(true);
});

test.each([null, '', 'true', 'invalid'])('does not enable the preview for %s', (value) => {
	holidayPreview.sync(value);

	expect(localStorage.getItem(storageKey)).toBeNull();
	expect(holidayPreview.isActive(false)).toBe(false);
});

test.each([
	[false, true],
	[true, false],
	[false, false]
])('does not use stored previews outside the dev browser (browser=%s, dev=%s)', (browser, dev) => {
	localStorage.setItem(storageKey, '1');
	holidayPreview.enabled = true;
	environment.browser = browser;
	environment.dev = dev;
	const read = vi.spyOn(Storage.prototype, 'getItem');
	const write = vi.spyOn(Storage.prototype, 'setItem');
	const remove = vi.spyOn(Storage.prototype, 'removeItem');

	holidayPreview.sync('0');

	expect(read).not.toHaveBeenCalled();
	expect(write).not.toHaveBeenCalled();
	expect(remove).not.toHaveBeenCalled();
	expect(holidayPreview.isActive(false)).toBe(false);
	expect(holidayPreview.isActive(true)).toBe(true);
});

test.each([
	['setItem', '1', true],
	['removeItem', '0', false],
	['getItem', null, false]
] as const)('reports a storage %s failure without breaking the page', (method, value, expected) => {
	const error = new DOMException('Storage blocked', 'SecurityError');
	vi.spyOn(Storage.prototype, method).mockImplementation(() => {
		throw error;
	});
	const log = vi.spyOn(console, 'error').mockImplementation(() => {});

	holidayPreview.sync(value);

	expect(log).toHaveBeenCalledExactlyOnceWith(
		'Unable to access the holiday preview preference:',
		error
	);
	expect(holidayPreview.isActive(false)).toBe(expected);
});
