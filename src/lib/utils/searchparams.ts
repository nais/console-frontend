import { goto } from '$app/navigation';
import { page } from '$app/state';

export const changeParams = (params: Record<string, string>, options = {}) => {
	const query = new URLSearchParams(page.url.searchParams);
	for (const [key, value] of Object.entries(params)) {
		if (value === '') {
			query.delete(key);
			continue;
		}
		query.set(key, value);
	}
	return goto(`?${query.toString()}`, options);
};

export function forwardPageUrl(currentUrl: URL, param: string, nextCursor: string | null) {
	const url = new URL(currentUrl);
	if (nextCursor !== null) {
		url.searchParams.append(param, nextCursor);
	} else {
		const previousCursors = url.searchParams.getAll(param).slice(0, -1);
		url.searchParams.delete(param);
		for (const cursor of previousCursors) url.searchParams.append(param, cursor);
	}
	return url;
}
