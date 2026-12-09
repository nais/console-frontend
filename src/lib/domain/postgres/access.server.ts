import { graphql, PostgresActionTargetStore } from '$houdini';
import { requireActionAccess } from '#lib/domain/access/actionAccess.js';
import { error, type RequestEvent } from '@sveltejs/kit';

const access = graphql(`
	query PostgresManagementAccess($team: Slug!) {
		me {
			... on User {
				isAdmin
			}
		}
		team(slug: $team) {
			viewerIsMember
		}
	}
`);

export async function requirePostgresAccess(event: RequestEvent, team: string) {
	const result = await access.fetch({ event, variables: { team }, policy: 'NetworkOnly' });
	if (result.errors?.length) {
		error(500, result.errors.map((item) => item.message).join('. '));
	}
	if (!result.data) {
		error(500, 'Could not verify permission to manage Postgres.');
	}
	if (
		!result.data.team.viewerIsMember &&
		!(result.data.me.__typename === 'User' && result.data.me.isAdmin)
	) {
		error(403, 'You do not have permission to manage Postgres for this team.');
	}
}

export async function requirePostgresAction(
	event: RequestEvent<{ team: string; env: string; postgres: string }>,
	permission: 'postgres.update' | 'postgres.delete'
) {
	const { team, env, postgres } = event.params;
	const result = await new PostgresActionTargetStore().fetch({
		event,
		variables: { team, env, name: postgres },
		policy: 'NetworkOnly'
	});
	if (result.errors?.length) error(503, 'Could not verify permission to manage Postgres.');
	const targetID = result.data?.team.environment.postgres.id;
	if (!targetID) error(404, 'Postgres instance not found.');
	await requireActionAccess(event, { targetID }, permission);
}
