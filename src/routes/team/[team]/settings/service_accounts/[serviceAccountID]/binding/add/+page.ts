import { requireActionAccess } from '#lib/domain/access/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { get } from 'svelte/store';

export async function load(event) {
	const parent = await event.parent();

	await requireActionAccess(
		event,
		{ targetID: event.params.serviceAccountID },
		'service_accounts.workload_bindings.manage'
	);

	const name = get(parent.ServiceAccountDetail)?.data?.serviceAccount?.name ?? 'Service Account';

	return {
		...(await addPageMeta(event, {
			title: 'Add Workload Binding',
			breadcrumbs: [
				{
					label: 'Settings',
					href: '/team/[team]/settings'
				},
				{
					label: 'Service Accounts',
					href: '/team/[team]/settings/service_accounts'
				},
				{
					label: name,
					href: '/team/[team]/settings/service_accounts/[serviceAccountID]'
				}
			]
		}))
	};
}
