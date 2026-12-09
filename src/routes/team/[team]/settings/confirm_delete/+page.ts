import { load_TeamDeleteKey } from '$houdini';
import { requireActionAccess } from '#lib/domain/access/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error } from '@sveltejs/kit';

export async function load(event) {
	const key = event.url.searchParams.get('key');
	if (!key) {
		error(400, 'Missing key');
	}

	const p = await event.parent();
	if (!p.viewerIsOwner && !p.isAdmin) {
		error(403, 'Only team owners or global administrators can confirm team deletion.');
	}
	await requireActionAccess(event, { teamSlug: event.params.team }, 'teams.delete');

	return {
		...(await addPageMeta(event, { title: 'Confirm Delete' })),
		...(await load_TeamDeleteKey({
			event,
			variables: {
				team: event.params.team,
				key: key
			}
		}))
	};
}
