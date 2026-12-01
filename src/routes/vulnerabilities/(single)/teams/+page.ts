import { addPageMeta } from '#lib/utils/pageMeta.js';
import { load_TenantV0sTeams } from '$houdini';

const rows = 20;

export async function load(event) {
	return {
		...(await addPageMeta(event, {
			title: 'Team Security Posture'
		})),
		...(await load_TenantV0sTeams({
			event,
			blocking: true,
			variables: {
				first: rows,
				after: event.url.searchParams.getAll('v0sTeamsAfter').at(-1) || null
			}
		}))
	};
}
