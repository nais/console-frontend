export function loginHref(url: URL) {
	return `/login?${new URLSearchParams({ returnTo: url.pathname + url.search + url.hash })}`;
}

export function loginReturnPath(value: string | null, origin: string) {
	if (!value?.startsWith('/') || value.startsWith('//') || !URL.canParse(value, origin)) return '/';

	const target = new URL(value, origin);
	if (
		target.origin !== origin ||
		/^\/(?:\/|%(?:2f|5c))/i.test(target.pathname) ||
		target.pathname === '/login' ||
		target.pathname === '/oauth2' ||
		target.pathname.startsWith('/oauth2/')
	) {
		return '/';
	}
	return target.pathname + target.search + target.hash;
}
