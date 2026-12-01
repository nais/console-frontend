import { load_TeamV0sOverview } from '$houdini';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { parseLabelsParam } from '#lib/domain/labels/labels.js';
import { teamV0sPage } from '#lib/domain/vulnerability/v0sOverview.js';

export async function load(event) {
	const team = event.params.team;
	const environmentName = event.url.searchParams.get('environment') || null;
	const labels = parseLabelsParam(event.url.searchParams.get('labels')) ?? [];
	const selection = { environmentName, labels };
	const { orderBy, pagination } = teamV0sPage(event.url.searchParams);
	return {
		...(await addPageMeta(event, {
			title: 'Vulnerabilities',
			docPath: '/services/vulnerabilities'
		})),
		...(await load_TeamV0sOverview({
			event,
			blocking: true,
			variables: {
				team,
				environments: environmentName ? [environmentName] : null,
				labels,
				orderBy,
				...pagination
			}
		})),
		selection,
		orderBy
	};
}
