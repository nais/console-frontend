import { onMount } from 'svelte';
import { holidayThemeDisabledCookie } from '../../src/lib/stores/holidayTheme.svelte.js';

const search = new URLSearchParams(window.location.search);
const pathname = search.get('path') ?? '/team/nais';

export const page = {
	data: {
		legacyDeployDisabled: search.has('legacy-disabled'),
		holidaySeason: search.has('holiday'),
		holidayThemeDisabled: document.cookie
			.split(';')
			.some((cookie) => cookie.trim() === `${holidayThemeDisabledCookie}=1`)
	},
	url: new URL(pathname, window.location.origin),
	params: { team: pathname.startsWith('/team/') ? pathname.split('/')[2] : undefined }
};

export function goto(): never {
	throw new Error('SvelteKit navigation is not available in standalone browser fixtures.');
}

export function afterNavigate(callback: () => void) {
	onMount(() => {
		callback();
		window.addEventListener('test:navigated', callback);
		return () => window.removeEventListener('test:navigated', callback);
	});
}
