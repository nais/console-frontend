import { load_TeamV0sCve } from '$houdini';
import {
	v0sCveFindingFilter,
	v0sCvePagination,
	v0sCveWorkloadFilter
} from '#lib/domain/vulnerability/v0sCve.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import type { PageLoad } from './$types';

const ROWS = 25;

export async function load(event: Parameters<PageLoad>[0]) {
	const { team, cve: identifier } = event.params;
	const rowFilter = v0sCveFindingFilter(identifier, event.url);
	return {
		teamSlug: team,
		identifier,
		...(await addPageMeta(event, {
			title: identifier,
			breadcrumbs: [{ label: 'Vulnerabilities', href: '/(console)/team/[team]/vulnerabilities' }]
		})),
		...(await load_TeamV0sCve({
			event,
			blocking: true,
			variables: {
				team,
				identifier,
				rowFilter,
				filter: v0sCveWorkloadFilter(identifier, event.url),
				...v0sCvePagination(event.url, ROWS)
			}
		}))
	};
}
