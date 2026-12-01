import { browser } from '$app/env';

const storageKey = 'console-holiday-motion-paused';

class HolidayMotion {
	paused = $state<boolean>();

	get animationsPaused(): boolean {
		return this.paused !== false;
	}

	restore(): void {
		if (!browser) return;

		try {
			this.paused = localStorage.getItem(storageKey) === '1';
		} catch (error) {
			console.error('Unable to restore the holiday animation preference:', error);
			this.paused ??= false;
		}
	}

	toggle(): void {
		if (!browser) return;

		this.paused = !this.paused;
		try {
			if (this.paused) {
				localStorage.setItem(storageKey, '1');
			} else {
				localStorage.removeItem(storageKey);
			}
		} catch (error) {
			console.error('Unable to save the holiday animation preference:', error);
		}
	}
}

export const holidayMotion = new HolidayMotion();
