import { loadActionAccess } from '#lib/domain/access/actionAccess.js';
import type { LoadEvent } from '@sveltejs/kit';

export async function loadBackupActions(event: LoadEvent, backups: readonly { id: string }[]) {
	return Object.fromEntries(
		await Promise.all(
			backups.map(
				async ({ id }) =>
					[
						id,
						await loadActionAccess(
							event,
							{ targetID: id },
							['postgres.backups.read', 'postgres.backups.delete'],
							'on this backup'
						)
					] as const
			)
		)
	);
}
