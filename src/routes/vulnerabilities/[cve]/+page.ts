import { load_GlobalV0sCve } from '$houdini';
import {
	v0sCveFindingFilter,
	v0sCvePagination,
	v0sCveTeamScope
} from '#lib/domain/vulnerability/v0sCve.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import type { PageLoad } from './$types';

const rows = 25;

export async function load(event: Parameters<PageLoad>[0]) {
	const identifier = event.params.cve;
	const rowFilter = v0sCveFindingFilter(identifier);
	return {
		identifier,
		...(await addPageMeta(event, { title: identifier })),
		...(await load_GlobalV0sCve({
			event,
			blocking: true,
			variables: {
				identifier,
				rowFilter,
				filter: { ...rowFilter, ...v0sCveTeamScope(event.url) },
				...v0sCvePagination(event.url, rows)
			}
		}))
	};
}
