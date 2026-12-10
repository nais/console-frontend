import { load_AdminUsers, UserSource } from '$houdini';
import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	const requestedSources = event.url.searchParams.get('source')?.split(',') ?? [];
	const sources = Object.values(UserSource).filter((source) => requestedSources.includes(source));
	const query = event.url.searchParams.get('query')?.trim() ?? '';
	const admin = event.url.searchParams.get('isAdmin');
	const isAdmin = admin === 'true' ? true : admin === 'false' ? false : undefined;
	const after = event.url.searchParams.get('after');
	const before = event.url.searchParams.get('before');

	event.depends('admin:users');

	return {
		sources,
		isAdmin,
		query,
		...(await addPageMeta(event, { title: 'Users' })),
		...(await load_AdminUsers({
			event,
			variables: {
				...(before ? { before, last: 20 } : { after, first: 20 }),
				filter: {
					sources: sources.length ? sources : undefined,
					isAdmin,
					query: query || undefined
				}
			}
		}))
	};
}
