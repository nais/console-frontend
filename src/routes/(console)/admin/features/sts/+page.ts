import { load_AdminFeatureEnvironments, load_AdminStsConfiguration } from '$houdini';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { get } from 'svelte/store';
import type { PageLoad } from './$types';

export const load: PageLoad = async (event) => {
	const meta = await addPageMeta(event, {
		title: 'Security Token Service (STS)',
		breadcrumbs: [{ label: 'Features', href: '/(console)/admin/features' }]
	});
	const { AdminFeatureEnvironments } = await load_AdminFeatureEnvironments({
		event,
		blocking: true
	});
	const { data, errors } = get(AdminFeatureEnvironments);
	const environments = errors?.length ? null : (data?.environments.nodes ?? null);
	const configurations = environments
		? await Promise.all(
				environments.map(async (environment) => {
					const fallback = 'Could not load the STS configuration.';
					try {
						const { AdminStsConfiguration } = await load_AdminStsConfiguration({
							event,
							blocking: true,
							variables: { environment: environment.name }
						});
						const { data, errors } = get(AdminStsConfiguration);
						const configuration = data?.admin?.stsConfiguration;
						return errors?.length || !configuration
							? { ...environment, error: errors?.[0]?.message ?? fallback }
							: { ...environment, configuration };
					} catch {
						return { ...environment, error: fallback };
					}
				})
			)
		: null;
	return { ...meta, configurations };
};
