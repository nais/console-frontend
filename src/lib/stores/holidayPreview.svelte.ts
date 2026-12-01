import { browser, dev } from '$app/env';

const storageKey = 'console-holiday-preview';

class HolidayPreview {
	enabled = $state(false);

	isActive(season = false): boolean {
		return season || (browser && dev && this.enabled);
	}

	sync(value: string | null): void {
		if (!browser || !dev) return;

		try {
			if (value === '1') {
				this.enabled = true;
				localStorage.setItem(storageKey, '1');
			} else if (value === '0') {
				this.enabled = false;
				localStorage.removeItem(storageKey);
			} else {
				this.enabled = localStorage.getItem(storageKey) === '1';
			}
		} catch (error) {
			console.error('Unable to access the holiday preview preference:', error);
		}
	}
}

export const holidayPreview = new HolidayPreview();
