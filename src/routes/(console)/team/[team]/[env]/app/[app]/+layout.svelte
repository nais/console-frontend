<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { ShTabs } from '#lib/shadcn/ui/index.js';
	import type { LayoutProps } from './$types';
	import AppActions from './AppActions.svelte';

	let { data, children }: LayoutProps = $props();
	let { AppLayout, viewerIsMember } = $derived(data);

	let app = $derived($AppLayout?.data?.team?.environment?.application ?? null);

	let routeId = $derived(page.route.id ?? '');
	let tabs = $derived(
		[
			{
				value: '/(console)/team/[team]/[env]/app/[app]',
				label: 'Overview',
				href: resolve('/(console)/team/[team]/[env]/app/[app]', page.params as never)
			},
			{
				value: '/(console)/team/[team]/[env]/app/[app]/instancegroup/[instancegroup]',
				label: 'Instance Groups',
				href: resolve('/(console)/team/[team]/[env]/app/[app]/instancegroup', page.params as never)
			},
			{
				value: '/(console)/team/[team]/[env]/app/[app]/vulnerabilities',
				label: 'Vulnerabilities',
				href: resolve(
					'/(console)/team/[team]/[env]/app/[app]/vulnerabilities',
					page.params as never
				)
			},
			{
				value: '/(console)/team/[team]/[env]/app/[app]/deploys',
				label: 'Deployments',
				href: resolve('/(console)/team/[team]/[env]/app/[app]/deploys', page.params as never)
			},
			{
				value: '/(console)/team/[team]/[env]/app/[app]/issues',
				label: 'Issues',
				href: resolve('/(console)/team/[team]/[env]/app/[app]/issues', page.params as never)
			},
			{
				value: '/(console)/team/[team]/[env]/app/[app]/utilization',
				label: 'Utilization',
				href: resolve('/(console)/team/[team]/[env]/app/[app]/utilization', page.params as never)
			},
			{
				value: '/(console)/team/[team]/[env]/app/[app]/network',
				label: 'Network',
				href: resolve('/(console)/team/[team]/[env]/app/[app]/network', page.params as never)
			},
			{
				value: '/(console)/team/[team]/[env]/app/[app]/logs',
				label: 'Logs',
				href: resolve('/(console)/team/[team]/[env]/app/[app]/logs', page.params as never)
			},
			{
				value: '/(console)/team/[team]/[env]/app/[app]/events',
				label: 'Events',
				href: resolve('/(console)/team/[team]/[env]/app/[app]/events', page.params as never)
			},
			{
				value: '/(console)/team/[team]/[env]/app/[app]/activity-log',
				label: 'Activity Log',
				href: resolve('/(console)/team/[team]/[env]/app/[app]/activity-log', page.params as never)
			}
		].filter((tab) => !data.legacyDeployDisabled || tab.label !== 'Deployments')
	);
	let activeTab = $derived(
		routeId?.startsWith('/(console)/team/[team]/[env]/app/[app]/instancegroup')
			? '/(console)/team/[team]/[env]/app/[app]/instancegroup/[instancegroup]'
			: routeId
	);
	let visibleTabs = $derived(tabs.some((tab) => tab.value === activeTab) ? tabs : []);
</script>

{#if app}
	<AppActions {viewerIsMember} {app} />
{/if}

{#if visibleTabs.length > 0}
	<ShTabs items={visibleTabs} activeValue={activeTab} variant="line" class="app-tabs">
		{@render children()}
	</ShTabs>
{:else}
	{@render children()}
{/if}
