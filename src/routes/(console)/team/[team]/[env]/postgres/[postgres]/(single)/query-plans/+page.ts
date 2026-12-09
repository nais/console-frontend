import { load_PostgresQueryPlans } from '$houdini';
import { addPageMeta } from '#lib/utils/pageMeta.js';

export const ssr = false;

export async function load(event) {
	return {
		...(await addPageMeta(event, {
			title: 'Query plans',
			pageHeaderTitle: event.params.postgres
		})),
		...(await load_PostgresQueryPlans({
			event,
			blocking: true,
			variables: {
				team: event.params.team,
				env: event.params.env,
				name: event.params.postgres
			}
		}))
	};
}
