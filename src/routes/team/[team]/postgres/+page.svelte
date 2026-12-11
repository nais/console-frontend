<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { afterNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { docURL } from '#lib/doc.js';
	import LabelFacets from '#lib/domain/labels/LabelFacets.svelte';
	import {
		creationDisabledReason,
		creationPermissions
	} from '#lib/domain/persistence/creationAccess.js';
	import DeletePostgresBackupModal, {
		type PostgresBackupDeletionTarget
	} from '#lib/domain/postgres/DeletePostgresBackupModal.svelte';
	import PostgresBackupsTable, {
		type PostgresBackupRow
	} from '#lib/domain/postgres/PostgresBackupsTable.svelte';
	import { envTagVariant } from '#lib/envTagVariant.js';
	import PostgreSQLIcon from '#lib/icons/PostgreSQLIcon.svelte';
	import CollapsibleSidebar from '#lib/ui/CollapsibleSidebar.svelte';
	import ButtonWithDisabledReason from '#lib/ui/ButtonWithDisabledReason.svelte';
	import ExternalLink from '#lib/ui/ExternalLink.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import Collection from '#lib/ui/Collection.svelte';
	import ResourceTable from '#lib/ui/ResourceTable.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import SurfaceCard from '#lib/ui/SurfaceCard.svelte';
	import { changeParams } from '#lib/utils/searchparams.js';
	import { onDestroy } from 'svelte';
	import {
		Alert,
		Checkbox,
		Loader,
		StatusIndicator,
		NavTabs,
		Tag,
		Td,
		Th,
		Tr
	} from '#lib/shadcn/ui/index.js';
	import { FunnelIcon, PlusIcon } from '#lib/icons/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let { TeamPostgres, ResourceCreationAccess, UserInfo } = $derived(data);
	let filtersOpen = $state(false);
	let backupToDelete = $state<PostgresBackupDeletionTarget | null>(null);
	let deletedBackupName = $state<string | null>(null);
	let backupRefreshFailed = $state(false);
	let routeVersion = 0;
	let deletedBackups = $state<{ id: string; createdAt: Date }[]>([]);
	const isDeleted = (b: { id: string; createdAt: Date }) =>
		deletedBackups.some((d) => d.id === b.id && d.createdAt.getTime() === b.createdAt.getTime());

	afterNavigate(({ from, to }) => {
		if (!from || from.url.pathname === to?.url.pathname) return;

		routeVersion++;
		backupToDelete = null;
		deletedBackupName = null;
		backupRefreshFailed = false;
	});

	onDestroy(() => {
		routeVersion++;
	});

	$effect(() => {
		if (!deletedBackupName) return;
		const timeout = window.setTimeout(() => (deletedBackupName = null), 30_000);
		return () => window.clearTimeout(timeout);
	});
	const selectedEnvironments = $derived(
		page.url.searchParams.get('environments')?.split(',').filter(Boolean) ?? []
	);
	const view = $derived(page.url.searchParams.get('view') === 'backups' ? 'backups' : 'postgres');
	function viewHref(next: 'postgres' | 'backups') {
		const entries = [...page.url.searchParams].filter(([key]) => key !== 'view');
		if (next === 'backups') entries.push(['view', 'backups']);
		const query = new URLSearchParams(entries).toString();
		return query ? `${page.url.pathname}?${query}` : page.url.pathname;
	}
	const selectedLabels = $derived(
		page.url.searchParams.get('labels')?.split(',').filter(Boolean) ?? []
	);
	let backups = $derived($TeamPostgres.data?.team.postgresBackups);
	let filteredBackups = $derived<PostgresBackupRow[]>(
		(backups?.nodes ?? [])
			.filter((backup) => !isDeleted(backup))
			.map((backup) => ({
				...backup,
				environmentName: backup.teamEnvironment.environment.name
			}))
	);
	let backupCount = $derived(
		Math.max(
			0,
			(backups?.pageInfo.totalCount ?? 0) - (backups?.nodes ?? []).filter(isDeleted).length
		)
	);

	function toggleEnvironment(environment: string) {
		const next = selectedEnvironments.includes(environment)
			? selectedEnvironments.filter((selected) => selected !== environment)
			: [...selectedEnvironments, environment];
		changeParams(
			{ environments: next.join(','), after: '', before: '', backupAfter: '', backupBefore: '' },
			{ noScroll: true }
		);
	}

	function handleLabelsChange(selected: string[]) {
		changeParams({ labels: selected.join(','), after: '', before: '' }, { noScroll: true });
	}
</script>

<GraphErrors errors={$TeamPostgres.errors} />
<GraphErrors errors={$ResourceCreationAccess.errors} />
{#if page.url.searchParams.get('deletionRequested')}
	<div class="deletion-alert">
		<Alert variant="success">
			Deletion requested for {page.url.searchParams.get('deletionRequested')}. Cleanup is
			asynchronous; the database may remain in this list until it completes.
		</Alert>
	</div>
{/if}
{#if deletedBackupName}
	<div class="deletion-alert">
		<Alert variant="success">
			Deletion requested for backup {deletedBackupName}. Cleanup continues asynchronously.
		</Alert>
	</div>
{/if}
{#if backupRefreshFailed}
	<div class="deletion-alert">
		<Alert variant="warning">
			The backup list could not be refreshed. Reload the page to see the latest backups.
		</Alert>
	</div>
{/if}

{#if $TeamPostgres.fetching && !$TeamPostgres.data}
	<div class="loading-centered" role="status" aria-label="Loading">
		<Loader size="3xlarge" />
	</div>
{:else if $TeamPostgres.data}
	{const postgreses = $derived($TeamPostgres.data.team.postgreses)}
	{#if backups}
		<NavTabs
			items={[
				{ value: 'postgres', label: 'Postgres', href: viewHref('postgres') },
				{ value: 'backups', label: 'Backups', href: viewHref('backups') }
			]}
			value={view}
			ariaLabel="Postgres views"
		/>
	{/if}
	<div class="layout-two-column" class:tab-content={!!backups}>
		<div>
			{#if backups && view === 'backups'}
				{@render backupList(backups)}
			{:else}
				{@render postgresList()}
			{/if}
		</div>
		{#snippet filtersToggle()}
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
		{#snippet postgresList()}
			<Collection
				title="Postgres"
				icon={PostgreSQLIcon}
				headerBorder={false}
				count={postgreses.pageInfo.totalCount}
			>
				{#snippet actions()}
					<ButtonWithDisabledReason
						as="a"
						href="{consoleBase}/team/{page.params.team}/postgres/create"
						reason={creationDisabledReason(
							$ResourceCreationAccess,
							$UserInfo.data?.me,
							data.teamSlug,
							creationPermissions.postgres
						)}
						size="small"
						variant="secondary"
						icon={PlusIcon}
					>
						Create Postgres
					</ButtonWithDisabledReason>
					{@render filtersToggle()}
				{/snippet}
				{#if postgreses.pageInfo.totalCount > 0}
					<ResourceTable label="Postgres">
						{#snippet header()}
							<Th class="status-column">Status</Th>
							<Th>Name</Th>
							<Th>Env</Th>
							<Th>Version</Th>
						{/snippet}
						{#each postgreses.edges as { node: postgres } (postgres.id)}
							{const state = $derived(postgres.state)}
							<Tr>
								<Td>
									<div class="status-cell">
										<StatusIndicator
											label={state.toLowerCase()}
											tone={state === 'AVAILABLE'
												? 'success'
												: state === 'DEGRADED'
													? 'danger'
													: 'warning'}
										/>
									</div>
								</Td>
								<Td>
									<a
										class="resource-name"
										href="{consoleBase}/team/{page.params.team}/{postgres.teamEnvironment
											.environment.name}/postgres/{postgres.name}"
									>
										{postgres.name}
									</a>
								</Td>
								<Td>
									<Tag
										size="xsmall"
										variant={envTagVariant(postgres.teamEnvironment.environment.name)}
									>
										{postgres.teamEnvironment.environment.name}
									</Tag>
								</Td>
								<Td><span class="table-meta">{postgres.majorVersion}</span></Td>
							</Tr>
						{/each}
					</ResourceTable>
				{:else}
					<EmptyState
						title="No Postgres found."
						description="Postgres provides managed relational databases in the cloud."
					>
						<ExternalLink href={docURL('/persistence/postgresql')}>
							Learn more about Postgres in Nais and how to get started.
						</ExternalLink>
					</EmptyState>
				{/if}
			</Collection>
			<Pagination
				page={postgreses.pageInfo}
				loaders={{
					loadPreviousPage: () =>
						changeParams(
							{ after: '', before: postgreses.pageInfo.startCursor ?? '' },
							{ noScroll: true }
						),
					loadNextPage: () =>
						changeParams(
							{ before: '', after: postgreses.pageInfo.endCursor ?? '' },
							{ noScroll: true }
						)
				}}
			/>
		{/snippet}
		{#snippet backupList(
			backups: NonNullable<typeof $TeamPostgres.data>['team']['postgresBackups']
		)}
			<div>
				<Collection title="Backups" icon={PostgreSQLIcon} headerBorder={false} count={backupCount}>
					{#snippet actions()}
						{@render filtersToggle()}
					{/snippet}
					{#if filteredBackups.length > 0}
						<PostgresBackupsTable
							backups={filteredBackups}
							teamSlug={page.params.team!}
							showSource
							canManage
							access={data.backupAccess}
							ondelete={(backup) =>
								(backupToDelete = {
									backup,
									teamSlug: data.teamSlug,
									pathname: page.url.pathname
								})}
						/>
					{:else}
						<EmptyState
							title="No backups."
							description="Backups remain available here even after their source Postgres database is deleted."
						/>
					{/if}
				</Collection>
				<Pagination
					page={backups.pageInfo}
					loaders={{
						loadPreviousPage: () =>
							changeParams(
								{ backupAfter: '', backupBefore: backups.pageInfo.startCursor ?? '' },
								{ noScroll: true }
							),
						loadNextPage: () =>
							changeParams(
								{ backupBefore: '', backupAfter: backups.pageInfo.endCursor ?? '' },
								{ noScroll: true }
							)
					}}
				/>
			</div>
		{/snippet}
		<CollapsibleSidebar bind:open={filtersOpen}>
			<SurfaceCard title="Filters">
				<details class="filter-section" open>
					<summary class="section-heading">Environments</summary>
					<div class="facet-list">
						{#each $TeamPostgres.data.team.environments as teamEnvironment (teamEnvironment.environment.name)}
							<Checkbox
								size="small"
								checked={selectedEnvironments.includes(teamEnvironment.environment.name)}
								onchange={() => toggleEnvironment(teamEnvironment.environment.name)}
							>
								<span class="facet-label">{teamEnvironment.environment.name}</span>
							</Checkbox>
						{/each}
					</div>
				</details>
				{#if view === 'postgres' && postgreses.facets.labels.length > 0}
					<LabelFacets
						labels={postgreses.facets.labels}
						{selectedLabels}
						onLabelsChange={handleLabelsChange}
					/>
				{/if}
			</SurfaceCard>
		</CollapsibleSidebar>
	</div>
{/if}

{#if backupToDelete?.pathname === page.url.pathname}
	<DeletePostgresBackupModal
		target={backupToDelete}
		ondeleted={async ({ id, name, createdAt }) => {
			const { pathname } = page.url;
			const version = routeVersion;
			deletedBackups = [...deletedBackups, { id, createdAt }];
			deletedBackupName = name;
			backupToDelete = null;
			backupRefreshFailed = false;
			let failed: boolean;
			try {
				const result = await TeamPostgres.fetch({ policy: 'NetworkOnly' });
				failed = Boolean(result.errors?.length);
			} catch {
				failed = true;
			}
			if (version === routeVersion && pathname === page.url.pathname) {
				backupRefreshFailed = failed;
			}
		}}
		onclose={() => (backupToDelete = null)}
	/>
{/if}

<style>
	.deletion-alert {
		margin-bottom: var(--nais-space-24);
	}
</style>
