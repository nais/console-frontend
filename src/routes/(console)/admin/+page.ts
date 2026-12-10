import { addPageMeta } from '#lib/utils/pageMeta.js';
import { load_AdminUsers } from '$houdini';
import { userAdminFilter, userSources, usersDependency } from './userFilters.js';

export async function load(event) {
	const sources = userSources(event.url.searchParams);
	const query = event.url.searchParams.get('query')?.trim() ?? '';
	const isAdmin = userAdminFilter(event.url.searchParams);
	const after = event.url.searchParams.get('after');
	const before = event.url.searchParams.get('before');

	event.depends(usersDependency);

	return {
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
