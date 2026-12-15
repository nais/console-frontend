<script lang="ts">
	import ApplicationTableRow from '#lib/domain/workload/ApplicationTableRow.svelte';
	import WorkloadListFilters from '#lib/domain/workload/WorkloadListFilters.svelte';
	import { FunnelIcon, PackageIcon } from '#lib/icons/index.js';
	import { Button, Th, type TableSortState } from '#lib/shadcn/ui/index.js';
	import CollapsibleSidebar from '#lib/ui/CollapsibleSidebar.svelte';
	import Collection from '#lib/ui/Collection.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import ResourceTable from '#lib/ui/ResourceTable.svelte';
	import SurfaceCard from '#lib/ui/SurfaceCard.svelte';
	import { pageSizeParam } from '#lib/utils/pageSize.js';
	import { changeParams } from '#lib/utils/searchparams.js';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import {
		ApplicationOrderField,
		OrderDirection,
		type ApplicationOrderField$options,
		type OrderDirection$options
	} from '$houdini';
	import { untrack } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let { Applications } = $derived(data);

	let filtersOpen = $state(false);

	const appliedSearch = $derived(page.url.searchParams.get('filter') ?? '');
	let searchDraft = $state(untrack(() => appliedSearch));

	afterNavigate(({ from, to, type }) => {
		if (
			from?.params?.team !== to?.params?.team ||
			((from?.url.searchParams.get('filter') ?? '') !== appliedSearch &&
				!(type === 'goto' && page.state.workloadSearchSubmission))
		) {
			searchDraft = appliedSearch;
		}
	});

	const totalApplications = $derived(
		$Applications.data?.team.applications.pageInfo.totalCount ?? 0
	);

	let selectedEnvironments: string[] = $derived(
		page.url.searchParams.get('environments')?.split(',').filter(Boolean) ?? []
	);

	let selectedStates: string[] = $derived(
		page.url.searchParams.get('states')?.split(',').filter(Boolean) ?? []
	);

	let selectedLabels: string[] = $derived(
		page.url.searchParams.get('labels')?.split(',').filter(Boolean) ?? []
	);

	const hasActiveFilters = $derived(
		!!appliedSearch ||
			selectedEnvironments.length > 0 ||
			selectedStates.length > 0 ||
			selectedLabels.length > 0
	);

	const currentSortField: ApplicationOrderField$options = $derived(
		(Object.values(ApplicationOrderField).find((f) =>
			page.url.searchParams.get('sort')?.startsWith(f)
		) as ApplicationOrderField$options | undefined) ?? ApplicationOrderField.ISSUES
	);

	const currentSortDirection: OrderDirection$options = $derived(
		(Object.values(OrderDirection).find((d) => page.url.searchParams.get('sort')?.endsWith(d)) as
			OrderDirection$options | undefined) ?? OrderDirection.DESC
	);

	const tableSort: TableSortState = $derived({
		orderBy: currentSortField,
		direction: currentSortDirection === OrderDirection.ASC ? 'ascending' : 'descending'
	});

	function setSort(key: string) {
		const field = Object.values(ApplicationOrderField).find((field) => field === key);
		if (!field) throw new Error(`Unsupported application sort field: ${key}`);
		const defaultDirection =
			field === ApplicationOrderField.NAME || field === ApplicationOrderField.ENVIRONMENT
				? OrderDirection.ASC
				: OrderDirection.DESC;
		const direction =
			field === currentSortField
				? currentSortDirection === OrderDirection.ASC
					? OrderDirection.DESC
					: OrderDirection.ASC
				: defaultDirection;
		changeParams({ sort: `${field}-${direction}`, after: '', before: '' }, { noScroll: true });
	}

	function updateFilters(params: Record<string, string>) {
		return changeParams(
			{ ...params, after: '', before: '' },
			{
				noScroll: true,
				state: params.filter === undefined ? {} : { workloadSearchSubmission: true }
			}
		);
	}
</script>

<GraphErrors errors={$Applications.errors} />

<div class="layout-two-column">
	<div>
		{const apps = $derived($Applications.data?.team.applications)}

		<Collection
			title="Apps"
			icon={PackageIcon}
			count={apps?.pageInfo.totalCount ?? 0}
			headerBorder={false}
		>
			{#snippet actions()}
				{#if hasActiveFilters}
					<Button
						variant="outline"
						size="small"
						onclick={() => {
							searchDraft = '';
							updateFilters({ filter: '', environments: '', states: '', labels: '' });
						}}
					>
						Clear filters
					</Button>
				{/if}
				<button
					type="button"
					class="sidebar-toggle"
					aria-expanded={filtersOpen}
					onclick={() => (filtersOpen = !filtersOpen)}
				>
					<FunnelIcon aria-hidden="true" style="font-size: var(--sh-font-size-base)" />
					Filters
				</button>
			{/snippet}
			{#if totalApplications > 0}
				<ResourceTable label="Applications" sort={tableSort} onsortchange={setSort}>
					{#snippet header()}
						<Th class="status-column" sortable sortKey={ApplicationOrderField.STATE}>Status</Th>
						<Th sortable sortKey={ApplicationOrderField.NAME}>Name</Th>
						<Th sortable sortKey={ApplicationOrderField.ENVIRONMENT}>Env</Th>
						<Th sortable sortKey={ApplicationOrderField.ISSUES}>Issues</Th>
						<Th sortable sortKey={ApplicationOrderField.DEPLOYMENT_TIME}>Deployed</Th>
						<Th>Instances</Th>
					{/snippet}
					{#each apps?.edges ?? [] as { node: app } (app.id)}
						<ApplicationTableRow {app} />
					{/each}
				</ResourceTable>
			{:else}
				<EmptyState
					title={hasActiveFilters
						? 'No applications match your filters.'
						: 'No applications found.'}
				/>
			{/if}
		</Collection>
		{#if totalApplications > 0}
			<Pagination
				page={apps?.pageInfo}
				pageSize={{
					value: data.pageSize,
					onchange: (value) =>
						changeParams(
							{ [pageSizeParam]: String(value), after: '', before: '' },
							{ noScroll: true, keepFocus: true }
						)
				}}
				loaders={{
					loadPreviousPage: () =>
						changeParams(
							{ before: apps?.pageInfo.startCursor ?? '', after: '' },
							{ noScroll: true }
						),
					loadNextPage: () =>
						changeParams({ after: apps?.pageInfo.endCursor ?? '', before: '' }, { noScroll: true })
				}}
			/>
		{/if}
	</div>

	<CollapsibleSidebar bind:open={filtersOpen}>
		<SurfaceCard title="Filters">
			<WorkloadListFilters
				filter={searchDraft}
				searchPlaceholder="Search apps..."
				searchLabel="Search applications"
				states={$Applications.data?.team.applications.facets?.states ?? []}
				environments={$Applications.data?.team.applications.facets?.environments ?? []}
				labels={$Applications.data?.team.applications.facets?.labels ?? []}
				{selectedStates}
				{selectedEnvironments}
				{selectedLabels}
				onFilterInput={(value) => (searchDraft = value)}
				onFilterSubmit={() => updateFilters({ filter: searchDraft })}
				onFilterClear={() => updateFilters({ filter: '' })}
				onStatesChange={(selected) => updateFilters({ states: selected.join(',') })}
				onEnvironmentsChange={(selected) => updateFilters({ environments: selected.join(',') })}
				onLabelsChange={(selected) => updateFilters({ labels: selected.join(',') })}
			/>
		</SurfaceCard>
	</CollapsibleSidebar>
</div>
