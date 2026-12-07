import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error } from '@sveltejs/kit';
import { get } from 'svelte/store';

export async function load(event) {
	const parent = await event.parent();

	if (!parent.viewerIsOwner && !parent.isAdmin) {
		error(403, 'You do not have access to this page');
	}

	const name = get(parent.ServiceAccountDetail)?.data?.serviceAccount?.name ?? 'Service Account';

	return {
		...(await addPageMeta(event, {
			title: 'Add Workload Binding',
			breadcrumbs: [
				{
					label: 'Settings',
					href: '/(console)/team/[team]/settings'
				},
				{
					label: 'Service Accounts',
					href: '/(console)/team/[team]/settings/service_accounts'
				},
				{
					label: name,
					href: '/(console)/team/[team]/settings/service_accounts/[serviceAccountID]'
				}
			]
		}))
	};
}
