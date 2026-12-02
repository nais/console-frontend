import { load_TenantV0sOverview } from '$houdini';
import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	const interval = event.url.searchParams.get('interval') ?? '7d';
	const [meta, overview] = await Promise.all([
		addPageMeta(event, { title: 'Vulnerabilities' }),
		load_TenantV0sOverview({ event, blocking: false })
	]);

	return {
		interval,
		...meta,
		...overview
	};
}
