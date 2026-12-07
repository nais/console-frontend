<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { NavTabs } from '#lib/shadcn/ui/index.js';
	import { canViewWebhooks } from '#lib/domain/webhooks/webhooks.js';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	const activeTab = $derived.by(() => {
		const routeId = page.route.id ?? '';
		if (routeId.startsWith('/(console)/team/[team]/settings/service_accounts')) {
			return '/(console)/team/[team]/settings/service_accounts';
		}
		if (routeId.startsWith('/(console)/team/[team]/settings/webhooks')) {
			return '/(console)/team/[team]/settings/webhooks';
		}
		return '/(console)/team/[team]/settings';
	});
	const tabs = $derived([
		{
			value: '/(console)/team/[team]/settings',
			label: 'Overview',
			href: resolve('/(console)/team/[team]/settings', page.params as never)
		},
		{
			value: '/(console)/team/[team]/settings/service_accounts',
			label: 'Service Accounts',
			href: resolve('/(console)/team/[team]/settings/service_accounts', page.params as never)
		},
		...(canViewWebhooks(data)
			? [
					{
						value: '/(console)/team/[team]/settings/webhooks',
						label: 'Webhooks',
						badge: 'Preview',
						href: resolve('/(console)/team/[team]/settings/webhooks', page.params as never)
					}
				]
			: [])
	]);
</script>

<NavTabs items={tabs} value={activeTab} ariaLabel="Team settings navigation" />
<div class="tab-content">
	{@render children()}
</div>
