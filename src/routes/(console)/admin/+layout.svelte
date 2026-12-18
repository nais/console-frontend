<script lang="ts">
	import { reconcilerWarningContext } from '#lib/reconcilerStatus.js';
	import { replacer } from '#lib/replacer.js';
	import { NavTabs } from '#lib/shadcn/ui/index.js';
	import PageHeader from '#lib/ui/PageHeader.svelte';
	import { page } from '$app/state';
	import { getContext } from 'svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	const reconcilerWarning = getContext<(() => boolean) | undefined>(reconcilerWarningContext);

	let currentRoute = $derived(page.route.id);
	const nav = [
		{
			tab: 'Users',
			routeId: '/(console)/admin',
			withSubRoutes: false
		},
		{
			tab: 'Teams',
			routeId: '/(console)/admin/teams',
			withSubRoutes: false
		},
		{
			tab: 'Reconcilers',
			routeId: '/(console)/admin/reconcilers',
			withSubRoutes: false
		},
		{
			tab: 'Service accounts',
			routeId: '/(console)/admin/service_accounts',
			withSubRoutes: true
		},
		{
			tab: 'Features',
			routeId: '/(console)/admin/features',
			withSubRoutes: true
		}
	];

	const isActive = (current: string | null, routeID: string, allWithPrefix = false) => {
		if (current === routeID) {
			return true;
		}
		if (current && allWithPrefix) {
			return current.startsWith(routeID);
		}
		return false;
	};

	let activeRoute = $derived(
		nav.find(({ routeId, withSubRoutes }) => isActive(currentRoute, routeId, withSubRoutes))
			?.routeId ?? ''
	);
</script>

<div class="page">
	<PageHeader />
	<div class="tabs-container">
		<NavTabs
			items={nav.map(({ tab, routeId }) => ({
				value: routeId,
				label: tab,
				href: replacer(routeId, {}),
				error:
					routeId === '/(console)/admin/reconcilers' && reconcilerWarning?.()
						? 'Reconcilers have errors'
						: undefined
			}))}
			activeValue={activeRoute}
			ariaLabel="Admin navigation"
		/>
	</div>
	<div class="container">
		{@render children?.()}
	</div>
</div>

<style>
	.page {
		margin-top: var(--spacing-layout);
		width: 100%;
	}

	.tabs-container {
		margin: 0 auto var(--nais-space-24);
		width: 100%;
		max-width: var(--page-max-width);
	}

	.container {
		margin: auto;
		width: 100%;
		max-width: var(--page-max-width);
	}
</style>
