import { addPageMeta } from '#lib/utils/pageMeta.js';
import { load_V0sCveList } from '$houdini';
import { v0sCveListVariables } from '#lib/domain/vulnerability/v0sCve.js';
import type { PageLoad } from './$types';

export async function load(event: Parameters<PageLoad>[0]) {
	const [meta, list] = await Promise.all([
		addPageMeta(event, { title: 'CVE Database' }),
		load_V0sCveList({ event, blocking: true, variables: v0sCveListVariables(event.url) })
	]);
	return {
		...meta,
		...list
	};
}
