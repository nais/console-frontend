import { load_PostgresActionTarget } from '$houdini';
import { loadActionAccess } from '#lib/domain/access/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { get } from 'svelte/store';

export async function load(event) {
	const { team, env, postgres } = event.params;
	const { PostgresActionTarget } = await load_PostgresActionTarget({
		event,
		blocking: true,
		variables: { team, env, name: postgres }
	});
	const postgresID = get(PostgresActionTarget).data?.team.environment.postgres.id;
	const postgresAccess = await loadActionAccess(
		event,
		postgresID ? { targetID: postgresID } : undefined,
		['postgres.update', 'postgres.delete'],
		'on this Postgres instance'
	);
	if (event.route.id === '/team/[team]/[env]/postgres/[postgres]/(single)') {
		return { postgresID, postgresAccess };
	}

	return {
		postgresID,
		postgresAccess,
		...(await addPageMeta(event, {
			breadcrumbs: [
				{
					label: event.params.postgres,
					href: '/team/[team]/[env]/postgres/[postgres]/(single)'
				}
			]
		}))
	};
}
