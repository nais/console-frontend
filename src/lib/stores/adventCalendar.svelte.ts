import { browser } from '$app/env';
import { parseAdventDay } from '#lib/domain/advent/calendar.js';

const storageKey = 'console-advent-opened';

class AdventCalendar {
	opened = $state<string[]>([]);
	ready = $state(false);
	isOpen = $state(false);
	selected = $state.raw<{
		day: number;
		year: number;
		trigger: HTMLElement;
		origin: { x: number; y: number; width: number; height: number };
	} | null>(null);

	restore() {
		if (!browser) return;
		try {
			const stored: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
			this.opened = Array.isArray(stored)
				? stored.filter(
						(value): value is string =>
							typeof value === 'string' && /^\d{4}-(?:[1-9]|1\d|2[0-4])$/.test(value)
					)
				: [];
		} catch (error) {
			console.error('Unable to restore opened advent days:', error);
		}
		this.ready = true;
	}

	hasOpened(year: number, day: number) {
		return this.opened.includes(`${year}-${day}`);
	}

	markOpened(year: number, day: number) {
		if (!browser || !parseAdventDay(String(day)) || this.hasOpened(year, day)) return;
		this.opened = [...this.opened, `${year}-${day}`];
		try {
			localStorage.setItem(storageKey, JSON.stringify(this.opened));
		} catch (error) {
			console.error('Unable to save opened advent day:', error);
		}
	}

	open(day: number, year: number, trigger: HTMLElement) {
		const source = trigger.querySelector<HTMLElement>('.present') ?? trigger;
		const { x, y, width, height } = source.getBoundingClientRect();
		this.selected = { day, year, trigger, origin: { x, y, width, height } };
		this.isOpen = true;
	}
}

export const adventCalendar = new AdventCalendar();
