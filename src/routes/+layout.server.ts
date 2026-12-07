import { dev } from '$app/env';
import { LEGACY_DEPLOY_DISABLED } from '$app/env/private';
import { holidayThemeDisabledCookie } from '#lib/stores/holidayTheme.svelte.js';

export async function load(event) {
	if (!['', 'false', 'true'].includes(LEGACY_DEPLOY_DISABLED)) {
		throw new Error('LEGACY_DEPLOY_DISABLED must be true or false');
	}

	let theme = event.cookies.get('theme');
	if (theme !== 'dark' && theme !== 'light') {
		theme = 'light';
	}
	const today = new Date();
	const month = today.getUTCMonth();
	const url = event.locals.loginPath ? new URL(event.locals.loginPath, event.url) : event.url;
	const holidayPreview = dev && url.searchParams.get('holiday') === '1';

	return {
		hasSession: Boolean(event.locals.user),
		loginPath: event.locals.loginPath ?? null,
		legacyDeployDisabled: LEGACY_DEPLOY_DISABLED === 'true',
		tenantName: event.locals.tenantName,
		githubOrganization: event.locals.githubOrganization,
		theme: theme as 'dark' | 'light',
		holidaySeason: holidayPreview || month === 11 || (month === 0 && today.getUTCDate() <= 6),
		holidayThemeDisabled: event.cookies.get(holidayThemeDisabledCookie) === '1',
		userAgent: event.request.headers.get('user-agent') || 'unknown'
	};
}
