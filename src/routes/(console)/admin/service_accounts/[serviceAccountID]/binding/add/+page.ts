import { addPageMeta } from '#lib/utils/pageMeta.js';
import { get } from 'svelte/store';

export async function load(event) {
	const { AdminServiceAccountDetail } = await event.parent();
	const name = get(AdminServiceAccountDetail)?.data?.serviceAccount?.name ?? 'Service Account';

	return {
		...(await addPageMeta(event, {
			title: 'Add Workload Binding',
			breadcrumbs: [
				{
					label: 'Service Accounts',
					href: '/(console)/admin/service_accounts'
				},
				{
					label: name,
					href: '/(console)/admin/service_accounts/[serviceAccountID]'
				}
			]
		}))
	};
}
