import { loadActionAccess } from '#lib/domain/access/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { get } from 'svelte/store';
import type { PageLoad } from './$types';

export async function load(event: Parameters<PageLoad>[0]) {
	const { ServiceAccountDetail } = await event.parent();
	const account = get(ServiceAccountDetail)?.data?.serviceAccount;
	const name = account?.name ?? 'Service Account';

	return {
		serviceAccountAccess: await loadActionAccess(
			event,
			account ? { targetID: account.id } : undefined,
			[
				'service_accounts.update',
				'service_accounts.delete',
				'service_accounts.roles.manage',
				'service_accounts.tokens.manage',
				'service_accounts.workload_bindings.manage'
			],
			'on this service account'
		),
		...(await addPageMeta(event, {
			title: name,
			pageHeaderTitle: 'Team Settings',
			docPath: '/operate/console/api/#service-accounts',
			breadcrumbs: [
				{
					label: 'Team Settings',
					href: '/team/[team]/settings'
				},
				{
					label: 'Service Accounts',
					href: '/team/[team]/settings/service_accounts'
				}
			]
		}))
	};
}
