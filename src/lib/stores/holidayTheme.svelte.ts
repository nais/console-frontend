import { browser } from '$app/env';

export const holidayThemeDisabledCookie = 'holiday-theme-disabled';

class HolidayTheme {
	#enabled = $state<boolean>();
	error = $state<string>();

	isEnabled(disabled = false): boolean {
		return this.#enabled ?? !disabled;
	}

	setEnabled(enabled: boolean): void {
		if (!browser) return;

		this.error = undefined;
		try {
			const preference = `${holidayThemeDisabledCookie}=1`;
			const maxAge = enabled ? 0 : 60 * 60 * 24 * 365;
			const secure = location.protocol === 'https:' ? '; Secure' : '';
			document.cookie = `${preference}; Max-Age=${maxAge}; Path=/; SameSite=Lax${secure}`;
			const disabled = document.cookie.split(';').some((cookie) => cookie.trim() === preference);
			if (disabled === enabled) throw new Error('Christmas theme cookie was not updated');
			this.#enabled = enabled;
		} catch (error) {
			console.error('Unable to save the Christmas theme preference:', error);
			this.error = 'Christmas theme preference could not be saved.';
		}
	}
}

export const holidayTheme = new HolidayTheme();
