import { load_AdminFeatureEnvironments, load_AdminStsConfiguration } from '$houdini';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import type { PageLoad } from './$types';

export const load: PageLoad = async (event) => {
	const meta = await addPageMeta(event, {
		title: 'Security Token Service (STS)',
		breadcrumbs: [{ label: 'Features', href: '/(console)/admin/features' }]
	});
	const environment = event.url.searchParams.get('environment') || '';
	const [environments, sts] = await Promise.all([
		load_AdminFeatureEnvironments({ event }),
		environment
			? load_AdminStsConfiguration({ event, variables: { environment } })
			: { AdminStsConfiguration: undefined }
	]);
	return { ...meta, ...environments, ...sts, environment };
};
