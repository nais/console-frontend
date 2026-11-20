import { vi } from 'vitest';
import { adventCalendar } from './adventCalendar.svelte.js';

vi.mock('$app/env', () => ({ browser: true }));

beforeEach(() => {
	localStorage.clear();
	adventCalendar.opened = [];
	adventCalendar.ready = false;
});

afterEach(() => vi.restoreAllMocks());

test('remembers opened days across reloads without hiding next year’s gift', () => {
	adventCalendar.markOpened(2026, 12);
	adventCalendar.markOpened(2026, 12);
	adventCalendar.opened = [];
	adventCalendar.restore();

	expect(adventCalendar.ready).toBe(true);
	expect(adventCalendar.opened).toEqual(['2026-12']);
	expect(adventCalendar.hasOpened(2026, 12)).toBe(true);
	expect(adventCalendar.hasOpened(2027, 12)).toBe(false);
});

test('ignores malformed saved days and invalid writes', () => {
	localStorage.setItem(
		'console-advent-opened',
		JSON.stringify(['2026-1', '2026-25', '2026-0', {}, 12, '2026-12'])
	);
	adventCalendar.restore();
	adventCalendar.markOpened(2026, 25);
	expect(adventCalendar.opened).toEqual(['2026-1', '2026-12']);
});

test('still offers the gift when saved state cannot be read', () => {
	vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
		throw new Error('Storage unavailable');
	});
	const error = vi.spyOn(console, 'error').mockImplementation(() => {});
	adventCalendar.restore();
	expect(adventCalendar.ready).toBe(true);
	expect(adventCalendar.hasOpened(2026, 12)).toBe(false);
	expect(error).toHaveBeenCalled();
});

test('keeps session read state when saving is unavailable', () => {
	vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
		throw new Error('Storage unavailable');
	});
	const error = vi.spyOn(console, 'error').mockImplementation(() => {});
	adventCalendar.markOpened(2026, 12);
	expect(adventCalendar.hasOpened(2026, 12)).toBe(true);
	expect(error).toHaveBeenCalled();
});
