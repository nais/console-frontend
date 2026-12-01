import { load_GlobalV0sCve } from '$houdini';
import {
	v0sCveFindingFilter,
	v0sCvePagination,
	v0sCveTeamScope,
	v0sCveWorkloadFilter
} from '#lib/domain/vulnerability/v0sCve.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import type { PageLoad } from './$types';

const rows = 25;

export async function load(event: Parameters<PageLoad>[0]) {
	const identifier = event.params.cve;
	const rowFilter = v0sCveFindingFilter(identifier, event.url);
	return {
		identifier,
		...(await addPageMeta(event, { title: identifier })),
		...(await load_GlobalV0sCve({
			event,
			blocking: true,
			variables: {
				identifier,
				rowFilter,
				filter: {
					...v0sCveWorkloadFilter(identifier, event.url),
					...v0sCveTeamScope(event.url)
				},
				...v0sCvePagination(event.url, rows)
			}
		}))
	};
}
