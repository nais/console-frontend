<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { ShTabs } from '#lib/shadcn/ui/index.js';
	import type { LayoutProps } from './$types';
	import JobActions from './JobActions.svelte';

	let { data, children }: LayoutProps = $props();
	let { JobLayout, viewerIsMember } = $derived(data);
	let job = $derived($JobLayout?.data?.team?.environment?.job ?? null);

	let routeId = $derived(page.route.id ?? '');
	let tabs = $derived(
		[
			{
				value: '/(console)/team/[team]/[env]/job/[job]',
				label: 'Overview',
				href: resolve('/(console)/team/[team]/[env]/job/[job]', page.params as never)
			},
			{
				value: '/(console)/team/[team]/[env]/job/[job]/vulnerabilities',
				label: 'Vulnerabilities',
				href: resolve(
					'/(console)/team/[team]/[env]/job/[job]/vulnerabilities',
					page.params as never
				)
			},
			{
				value: '/(console)/team/[team]/[env]/job/[job]/network',
				label: 'Network',
				href: resolve('/(console)/team/[team]/[env]/job/[job]/network', page.params as never)
			},
			{
				value: '/(console)/team/[team]/[env]/job/[job]/deploys',
				label: 'Deployments',
				href: resolve('/(console)/team/[team]/[env]/job/[job]/deploys', page.params as never)
			},
			{
				value: '/(console)/team/[team]/[env]/job/[job]/issues',
				label: 'Issues',
				href: resolve('/(console)/team/[team]/[env]/job/[job]/issues', page.params as never)
			},
			{
				value: '/(console)/team/[team]/[env]/job/[job]/logs',
				label: 'Logs',
				href: resolve('/(console)/team/[team]/[env]/job/[job]/logs', page.params as never)
			},
			{
				value: '/(console)/team/[team]/[env]/job/[job]/events',
				label: 'Events',
				href: resolve('/(console)/team/[team]/[env]/job/[job]/events', page.params as never)
			},
			{
				value: '/(console)/team/[team]/[env]/job/[job]/activity-log',
				label: 'Activity Log',
				href: resolve('/(console)/team/[team]/[env]/job/[job]/activity-log', page.params as never)
			}
		].filter((tab) => !data.legacyDeployDisabled || tab.label !== 'Deployments')
	);
	let visibleTabs = $derived(tabs.some((tab) => tab.value === routeId) ? tabs : []);
</script>

<JobActions {viewerIsMember} {job} />

{#if visibleTabs.length > 0}
	<ShTabs items={visibleTabs} activeValue={routeId} variant="line">
		{@render children()}
	</ShTabs>
{:else}
	{@render children()}
{/if}
