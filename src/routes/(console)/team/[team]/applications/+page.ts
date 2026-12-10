import { parseLabelsParam } from '#lib/domain/labels/labels.js';
import { urlToOrderDirection, urlToOrderField } from '#lib/ui/OrderByMenu.svelte';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { ApplicationOrderField, load_Applications, OrderDirection } from '$houdini';
import type { TeamApplicationsFilter } from '$houdini/graphql/inputs';

import { pageSizeParam, parsePageSize } from '#lib/utils/pageSize.js';

export async function load(event) {
	const filter: string = event.url.searchParams.get('filter') || '';
	const environments: string[] | undefined =
		event.url.searchParams.get('environments')?.split(',').filter(Boolean) || undefined;

	const states: string[] | undefined =
		event.url.searchParams.get('states')?.split(',').filter(Boolean) || undefined;

	const labels = parseLabelsParam(event.url.searchParams.get('labels'));

	const after = event.url.searchParams.get('after') || '';
	const before = event.url.searchParams.get('before') || '';
	const pageSize = parsePageSize(event.url.searchParams.get(pageSizeParam));

	return {
		...(await addPageMeta(event, {
			title: 'Applications',
			pageHeaderTitle: '',
			docPath: '/workloads/application'
		})),
		...(await load_Applications({
			event,
			blocking: true,
			variables: {
				team: event.params.team,
				filter: { name: filter, environments, states, labels } as TeamApplicationsFilter,
				orderBy: {
					field: urlToOrderField(ApplicationOrderField, ApplicationOrderField.ISSUES, event.url),
					direction: urlToOrderDirection(event.url, OrderDirection.DESC)
				},
				...(before ? { before, last: pageSize } : { after, first: pageSize })
			}
		})),
		pageSize
	};
}
