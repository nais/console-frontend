import { load_EditPostgres } from '$houdini';
import { requireActionAccess } from '#lib/domain/access/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error } from '@sveltejs/kit';

export async function load(event) {
	const { postgresID } = await event.parent();
	if (!postgresID) error(404, 'Postgres instance not found.');
	await requireActionAccess(event, { targetID: postgresID }, 'postgres.update');
	return {
		...(await addPageMeta(event, { title: 'Edit Postgres' })),
		...(await load_EditPostgres({
			event,
			blocking: true,
			variables: { team: event.params.team, env: event.params.env, name: event.params.postgres }
		}))
	};
}
