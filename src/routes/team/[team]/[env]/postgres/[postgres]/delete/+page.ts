import { load_PostgresOverview } from '$houdini';
import { requireActionAccess } from '#lib/domain/access/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error } from '@sveltejs/kit';

export async function load(event) {
	const { postgresID } = await event.parent();
	if (!postgresID) error(404, 'Postgres instance not found.');
	await requireActionAccess(event, { targetID: postgresID }, 'postgres.delete');
	return {
		...(await addPageMeta(event, { title: 'Delete Postgres' })),
		...(await load_PostgresOverview({
			event,
			blocking: true,
			variables: { team: event.params.team, env: event.params.env, name: event.params.postgres }
		}))
	};
}
