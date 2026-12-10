import { parseLabelsParam } from '#lib/domain/labels/labels.js';
import { teamV0sPage, workloadScanStatuses } from '#lib/domain/vulnerability/v0sOverview.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { load_TeamV0sOverview } from '$houdini';

export async function load(event) {
	const team = event.params.team;
	const environmentName = event.url.searchParams.get('environment') || null;
	const labels = parseLabelsParam(event.url.searchParams.get('labels')) ?? [];
	const scanStatuses = workloadScanStatuses(event.url.searchParams);
	const selection = { environmentName, labels, scanStatuses };
	const { orderBy, pageSize, pagination } = teamV0sPage(event.url.searchParams);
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
				scanStatuses: scanStatuses.length ? scanStatuses : null,
				orderBy,
				...pagination
			}
		})),
		selection,
		orderBy,
		pageSize
	};
}
