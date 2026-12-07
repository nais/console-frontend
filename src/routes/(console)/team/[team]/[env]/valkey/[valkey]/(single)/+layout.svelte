<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { NavTabs } from '#lib/shadcn/ui/index.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	const tabs = $derived([
		{
			value: '/(console)/team/[team]/[env]/valkey/[valkey]/(single)',
			label: 'Overview',
			href: resolve('/(console)/team/[team]/[env]/valkey/[valkey]/(single)', page.params as never)
		},
		{
			value: '/(console)/team/[team]/[env]/valkey/[valkey]/(single)/insights',
			label: 'Insights',
			href: resolve(
				'/(console)/team/[team]/[env]/valkey/[valkey]/(single)/insights',
				page.params as never
			)
		}
	]);
</script>

<NavTabs items={tabs} value={page.route.id ?? ''} ariaLabel="Valkey navigation" />
<div class="tab-content">
	{@render children()}
</div>
