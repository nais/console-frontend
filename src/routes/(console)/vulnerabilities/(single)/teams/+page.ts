import { addPageMeta } from '#lib/utils/pageMeta.js';
import { load_TenantV0sTeams } from '$houdini';
import { v0sTeamOrder } from '#lib/domain/vulnerability/v0sTeamOrder.js';

const rows = 20;

export async function load(event) {
	const [meta, teams] = await Promise.all([
		addPageMeta(event, { title: 'Team Security Posture' }),
		load_TenantV0sTeams({
			event,
			blocking: true,
			variables: {
				first: rows,
				orderBy: v0sTeamOrder(event.url),
				after: event.url.searchParams.getAll('v0sTeamsAfter').at(-1) || null
			}
		})
	]);
	return {
		...meta,
		...teams
	};
}
