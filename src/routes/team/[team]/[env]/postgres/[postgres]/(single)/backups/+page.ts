import { load_PostgresBackups } from '$houdini';
import { loadBackupActions } from '#lib/domain/postgres/backupAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error } from '@sveltejs/kit';
import { get } from 'svelte/store';

const rows = 25;

export async function load(event) {
	event.depends('console:postgres-backup-access');
	const { viewerIsMember } = await event.parent();
	if (!viewerIsMember) {
		error(403, 'Only team members can view Postgres backups.');
	}

	const after = event.url.searchParams.get('after') || '';
	const before = event.url.searchParams.get('before') || '';

	const result = await load_PostgresBackups({
		event,
		blocking: true,
		variables: {
			team: event.params.team,
			env: event.params.env,
			name: event.params.postgres,
			...(before ? { before, last: rows } : { after, first: rows })
		}
	});
	return {
		...(await addPageMeta(event, { title: 'Backups' })),
		...result,
		backupAccess: await loadBackupActions(
			event,
			get(result.PostgresBackups).data?.team.postgresBackups.nodes ?? []
		)
	};
}
