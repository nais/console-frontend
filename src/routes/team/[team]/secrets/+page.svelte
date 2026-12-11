<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { page } from '$app/state';
	import { ActivityLogActivityType, OrderDirection, SecretOrderField } from '$houdini';
	import { docURL } from '#lib/doc.js';
	import TeamActivityCard from '#lib/domain/activity/TeamActivityCard.svelte';
	import LabelFacets from '#lib/domain/labels/LabelFacets.svelte';
	import {
		callerID,
		creationDisabledReason,
		creationPermissions
	} from '#lib/domain/persistence/creationAccess.js';
	import CreateKeyValueResource from '#lib/domain/resources/CreateKeyValueResource.svelte';
	import { envTagVariant } from '#lib/envTagVariant.js';
	import CollapsibleSidebar from '#lib/ui/CollapsibleSidebar.svelte';
	import ButtonWithDisabledReason from '#lib/ui/ButtonWithDisabledReason.svelte';
	import ExternalLink from '#lib/ui/ExternalLink.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import Collection from '#lib/ui/Collection.svelte';
	import ListFilters from '#lib/ui/ListFilters.svelte';
	import ResourceTable from '#lib/ui/ResourceTable.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import SurfaceCard from '#lib/ui/SurfaceCard.svelte';
	import Time from '#lib/ui/Time.svelte';
	import { changeParams } from '#lib/utils/searchparams.js';
	import { Tag, Td, Th, Tr, type TableSortState } from '#lib/shadcn/ui/index.js';
	import { FunnelIcon, PadlockLockedIcon, PlusIcon } from '#lib/icons/index.js';
	import type { PageProps } from './$types';

	type SecretOrderFieldOptions = (typeof SecretOrderField)[keyof typeof SecretOrderField];
	type OrderDirectionOptions = (typeof OrderDirection)[keyof typeof OrderDirection];

	let { data }: PageProps = $props();
	let { Secrets, ResourceCreationAccess, UserInfo, teamSlug } = $derived(data);
	const creationReason = $derived(
		creationDisabledReason(
			$ResourceCreationAccess,
			$UserInfo.data?.me,
			teamSlug,
			creationPermissions.secret
		)
	);

	let filter = $state(page.url.searchParams.get('nameFilter') ?? '');

	let after: string = $derived($Secrets.variables?.after ?? '');
	let before: string = $derived($Secrets.variables?.before ?? '');

	const inUseFilter = $derived(page.url.searchParams.get('inUse'));
	const selectedEnvironments: string[] = $derived(
		page.url.searchParams.get('environments')?.split(',').filter(Boolean) ?? []
	);
	let selectedLabels: string[] = $derived(
		page.url.searchParams.get('labels')?.split(',').filter(Boolean) ?? []
	);

	const inUseFacets = $derived($Secrets.data?.team.secrets.facets?.inUse ?? []);
	const environmentFacets = $derived($Secrets.data?.team.secrets.facets?.environments ?? []);
	const displayEnvironmentFacets = $derived([
		...environmentFacets,
		...selectedEnvironments
			.filter((e) => !environmentFacets.some((f) => f.value === e))
			.map((e) => ({ value: e, count: 0 }))
	]);

	function toggleInUse(value: string) {
		const next = inUseFilter === value ? '' : value;
		changeParams({ inUse: next, after: '', before: '' }, { noScroll: true });
	}

	function toggleEnvironment(env: string) {
		const isSelected = selectedEnvironments.includes(env);
		const next = isSelected
			? selectedEnvironments.filter((e) => e !== env)
			: [...selectedEnvironments, env];
		changeParams({ environments: next.join(','), after: '', before: '' }, { noScroll: true });
	}

	function handleLabelsChange(selected: string[]) {
		changeQuery({
			labels: selected.join(','),
			after: '',
			before: ''
		});
	}

	const changeQuery = (
		params: {
			after?: string;
			before?: string;
			newFilter?: string;
			labels?: string;
		} = {}
	) => {
		changeParams({
			before: params.before ?? before,
			after: params.after ?? after,
			nameFilter: params.newFilter ?? filter,
			environments: selectedEnvironments.join(','),
			labels: params.labels ?? (selectedLabels.join(',') || '')
		});
	};

	const currentSortField: SecretOrderFieldOptions = $derived(
		(Object.values(SecretOrderField).find((f) =>
			page.url.searchParams.get('sort')?.startsWith(f)
		) as SecretOrderFieldOptions | undefined) ?? SecretOrderField.NAME
	);

	const currentSortDirection: OrderDirectionOptions = $derived(
		(Object.values(OrderDirection).find((d) => page.url.searchParams.get('sort')?.endsWith(d)) as
			OrderDirectionOptions | undefined) ?? OrderDirection.ASC
	);

	const tableSort: TableSortState = $derived({
		orderBy: currentSortField,
		direction: currentSortDirection === OrderDirection.ASC ? 'ascending' : 'descending'
	});

	function setSort(key: string) {
		const field = Object.values(SecretOrderField).find((field) => field === key);
		if (!field) throw new Error(`Unsupported secret sort field: ${key}`);
		const defaultDirection =
			field === SecretOrderField.NAME || field === SecretOrderField.ENVIRONMENT
				? OrderDirection.ASC
				: OrderDirection.DESC;
		const direction =
			field === currentSortField
				? currentSortDirection === OrderDirection.ASC
					? OrderDirection.DESC
					: OrderDirection.ASC
				: defaultDirection;
		changeParams({ sort: `${field}-${direction}`, after: '', before: '' });
	}

	let createSecretOpen = $state(false);
	let filtersOpen = $state(false);

	const environments = $derived.by(() => {
		const team = $Secrets.data?.team;
		return (
			team?.environments.map(({ environment }) => ({
				name: environment.name,
				existingNames: team.secrets.edges
					.filter(({ node }) => node.teamEnvironment.environment.name === environment.name)
					.map(({ node }) => node.name)
			})) ?? []
		);
	});
</script>

<GraphErrors errors={$ResourceCreationAccess.errors} />
{#if $Secrets.errors}
	<GraphErrors errors={$Secrets.errors} />
{:else if $Secrets.data}
	{const secrets = $derived($Secrets.data.team.secrets)}
	<div class="layout-two-column">
		<div>
			<Collection
				title="Secrets"
				icon={PadlockLockedIcon}
				headerBorder={false}
				count={secrets.pageInfo.totalCount}
			>
				{#snippet actions()}
					<ButtonWithDisabledReason
						variant="secondary"
						size="small"
						reason={creationReason}
						onclick={() => (createSecretOpen = true)}
						icon={PlusIcon}
					>
						Create Secret
					</ButtonWithDisabledReason>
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
				{#if secrets.pageInfo.totalCount > 0}
					<ResourceTable label="Secrets" sort={tableSort} onsortchange={setSort}>
						{#snippet header()}
							<Th sortable sortKey={SecretOrderField.NAME}>Name</Th>
							<Th sortable sortKey={SecretOrderField.ENVIRONMENT}>Env</Th>
							<Th>Usage</Th>
							<Th sortable sortKey={SecretOrderField.LAST_MODIFIED_AT}>Last modified</Th>
						{/snippet}
						{#each secrets.edges as { node: secret } (secret.id)}
							<Tr>
								<Td>
									<a
										class="resource-name"
										href="{consoleBase}/team/{teamSlug}/{secret.teamEnvironment.environment
											.name}/secret/{secret.name}"
									>
										{secret.name}
									</a>
								</Td>
								<Td>
									<Tag
										size="xsmall"
										variant={envTagVariant(secret.teamEnvironment.environment.name)}
									>
										{secret.teamEnvironment.environment.name}
									</Tag>
								</Td>
								<Td>
									{#if secret.workloads.pageInfo.totalCount > 0}
										<span class="table-meta">
											In use by {secret.workloads.pageInfo.totalCount} workload{secret.workloads
												.pageInfo.totalCount > 1
												? 's'
												: ''}
										</span>
									{:else}
										<span class="table-meta">Not in use</span>
									{/if}
								</Td>
								<Td>
									<span class="table-meta">
										{#if secret.lastModifiedAt}
											<Time time={secret.lastModifiedAt} distance />
										{:else}
											<code>n/a</code>
										{/if}
									</span>
								</Td>
							</Tr>
						{/each}
					</ResourceTable>
				{:else}
					<EmptyState
						title="No secrets found."
						description="Secrets are used to store sensitive data for your applications."
					>
						<ExternalLink href={docURL('/services/secrets')}>
							Learn more about secrets in Nais and how to get started.
						</ExternalLink>
					</EmptyState>
				{/if}
			</Collection>
			<Pagination
				page={secrets.pageInfo}
				loaders={{
					loadPreviousPage: () => {
						changeQuery({ before: secrets.pageInfo.startCursor ?? '', after: '' });
					},
					loadNextPage: () => {
						changeQuery({ after: secrets.pageInfo.endCursor ?? '', before: '' });
					}
				}}
			/>
		</div>
		<CollapsibleSidebar bind:open={filtersOpen}>
			{#snippet extras()}
				<TeamActivityCard
					{teamSlug}
					viewAllHref="{consoleBase}/team/{teamSlug}/activity-log"
					filter={{
						activityTypes: [
							ActivityLogActivityType.SECRET_CREATED,
							ActivityLogActivityType.SECRET_UPDATED,
							ActivityLogActivityType.SECRET_VALUE_ADDED,
							ActivityLogActivityType.SECRET_VALUE_UPDATED,
							ActivityLogActivityType.SECRET_VALUE_REMOVED,
							ActivityLogActivityType.SECRET_DELETED,
							ActivityLogActivityType.SECRET_VALUES_VIEWED
						]
					}}
				/>
			{/snippet}
			<SurfaceCard title="Filters">
				<ListFilters
					{filter}
					searchPlaceholder="Filter by name"
					searchLabel="Filter secrets"
					onFilterInput={(v) => (filter = v)}
					onFilterSubmit={() => changeQuery({ newFilter: filter })}
					onFilterClear={() => {
						filter = '';
						changeQuery({ newFilter: '' });
					}}
				>
					{#if displayEnvironmentFacets.length > 0}
						<details class="filter-section" open>
							<summary class="section-heading">Environments</summary>
							<div class="facet-list">
								{#each displayEnvironmentFacets as facet (facet.value)}
									<label class="facet-item">
										<input
											type="checkbox"
											checked={selectedEnvironments.includes(facet.value)}
											onchange={() => toggleEnvironment(facet.value)}
										/>
										<span class="facet-label">{facet.value}</span>
										<span class="facet-count">{facet.count}</span>
									</label>
								{/each}
							</div>
						</details>
					{/if}
					{#if inUseFacets.length > 0 || inUseFilter !== null}
						<details class="filter-section" open>
							<summary class="section-heading">Usage</summary>
							<div class="facet-list">
								{#each ['true', 'false'] as value (value)}
									{const count = $derived(
										inUseFacets.find((f) => String(f.value) === value)?.count ?? 0
									)}
									<label class="facet-item">
										<input
											type="checkbox"
											checked={inUseFilter === value}
											onchange={() => toggleInUse(value)}
										/>
										<span class="facet-label">{value === 'true' ? 'In use' : 'Not in use'}</span>
										<span class="facet-count">{count}</span>
									</label>
								{/each}
							</div>
						</details>
					{/if}
					{#if ($Secrets.data?.team.secrets.facets?.labels ?? []).length > 0}
						<LabelFacets
							labels={$Secrets.data?.team.secrets.facets?.labels ?? []}
							{selectedLabels}
							onLabelsChange={handleLabelsChange}
						/>
					{/if}
				</ListFilters>
			</SurfaceCard>
		</CollapsibleSidebar>
	</div>
	{#if createSecretOpen && !creationReason}
		<CreateKeyValueResource
			kind="secret"
			team={teamSlug}
			callerID={callerID($UserInfo.data?.me)}
			bind:open={createSecretOpen}
			{environments}
		/>
	{/if}
{/if}
