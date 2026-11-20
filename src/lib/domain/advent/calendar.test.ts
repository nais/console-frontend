import { adventTips, getAdventCalendar } from './calendar.js';

test('provides 24 distinct tips with Nais documentation links', () => {
	expect(adventTips).toHaveLength(24);
	expect(new Set(adventTips.map((tip) => tip.title)).size).toBe(24);
	for (const tip of adventTips) {
		expect(tip.title).not.toBe('');
		expect(tip.text).not.toBe('');
		expect(tip.link).toMatch(/^\/[\w/-]+\/$/);
	}
});

test.each([
	['2026-11-30', null, 0],
	['2026-12-01', 1, 1],
	['2026-12-12', 12, 12],
	['2026-12-24', 24, 24],
	['2026-12-25', null, 24],
	['2026-12-31', null, 24],
	['2027-01-01', null, 0]
])('selects the daily gift and unlocked days on %s', (date, today, unlockedDays) => {
	expect(getAdventCalendar(date)).toMatchObject({
		year: Number(date.slice(0, 4)),
		today,
		unlockedDays
	});
});

test.each(['1', '12', '24'])('previews day %s outside December', (day) => {
	expect(getAdventCalendar('2026-11-12', day)).toMatchObject({
		today: Number(day),
		unlockedDays: Number(day),
		href: `/advent?day=${day}`
	});
});

test.each(['0', '25', '-1', '1.5', '01', ' 2', '2 ', '1e1', '12foo', '', null])(
	'ignores invalid day override %s without changing the calendar date',
	(day) => {
		expect(getAdventCalendar('2026-12-05', day)).toMatchObject({
			today: 5,
			unlockedDays: 5,
			previewDay: null,
			href: '/advent'
		});
	}
);
