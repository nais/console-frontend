<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import HeaderActions from '#lib/ui/HeaderActions.svelte';
	import { clonePostgresHref } from '#lib/domain/postgres/recovery.js';
	import { actionDisabledReason } from '#lib/domain/access/actionAccess.js';
	import {
		ActionMenu,
		ActionMenuDivider,
		ActionMenuItem,
		Button,
		NavTabs
	} from '#lib/shadcn/ui/index.js';
	import { MenuElipsisVerticalIcon, PencilWritingIcon, TrashIcon } from '#lib/icons/index.js';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();
	let routeId = $derived(page.route.id ?? '');
	let metricsSearch = $derived.by(() => {
		const params = new SvelteURLSearchParams(page.url.searchParams);
		params.delete('database');
		if (routeId.endsWith('/insights') || routeId.endsWith('/queries')) {
			params.set('interval', page.data.interval);
		} else if (routeId.endsWith('/cost')) {
			params.delete('interval');
		}
		const search = params.toString();
		return search ? `?${search}` : '';
	});
	let tabs = $derived([
		{
			value: '/team/[team]/[env]/postgres/[postgres]/(single)',
			label: 'Overview',
			href: resolve('/team/[team]/[env]/postgres/[postgres]/(single)', page.params as never)
		},
		...(data.viewerIsMember
			? [
					{
						value: '/team/[team]/[env]/postgres/[postgres]/(single)/backups',
						label: 'Backups',
						href: resolve(
							'/team/[team]/[env]/postgres/[postgres]/(single)/backups',
							page.params as never
						)
					}
				]
			: []),
		{
			value: '/team/[team]/[env]/postgres/[postgres]/(single)/insights',
			label: 'Insights',
			href: `${resolve(
				'/team/[team]/[env]/postgres/[postgres]/(single)/insights',
				page.params as never
			)}${metricsSearch}`
		},
		{
			value: '/team/[team]/[env]/postgres/[postgres]/(single)/queries',
			label: 'Queries',
			href: `${resolve('/team/[team]/[env]/postgres/[postgres]/(single)/queries', page.params as never)}${metricsSearch}`
		},
		{
			value: '/team/[team]/[env]/postgres/[postgres]/(single)/logs',
			label: 'Logs',
			href: resolve('/team/[team]/[env]/postgres/[postgres]/(single)/logs', page.params as never)
		},
		{
			value: '/team/[team]/[env]/postgres/[postgres]/(single)/cost',
			label: 'Cost',
			href: resolve('/team/[team]/[env]/postgres/[postgres]/(single)/cost', page.params as never)
		}
	]);
</script>

<HeaderActions>
	<ActionMenu>
		{#snippet trigger(props)}
			<Button
				variant="secondary"
				size="small"
				icon={MenuElipsisVerticalIcon}
				iconPosition="right"
				{...props}
			>
				Actions
			</Button>
		{/snippet}
		<ActionMenuItem
			icon={PencilWritingIcon}
			href={resolve('/team/[team]/[env]/postgres/[postgres]/edit', page.params as never)}
			disabledReason={actionDisabledReason(data.postgresAccess, 'postgres.update')}
		>
			Edit
		</ActionMenuItem>
		{#if data.viewerIsMember || data.isAdmin}
			<ActionMenuDivider />
			<ActionMenuItem
				href={clonePostgresHref(page.params.team!, page.params.env!, page.params.postgres!)}
			>
				Clone database
			</ActionMenuItem>
		{/if}
		<ActionMenuDivider />
		<ActionMenuItem
			icon={TrashIcon}
			variant="danger"
			href={resolve('/team/[team]/[env]/postgres/[postgres]/delete', page.params as never)}
			disabledReason={actionDisabledReason(data.postgresAccess, 'postgres.delete')}
		>
			Delete
		</ActionMenuItem>
	</ActionMenu>
</HeaderActions>

<NavTabs items={tabs} value={routeId} ariaLabel="Postgres navigation" />
<div class="tab-content">
	{@render children()}
</div>
