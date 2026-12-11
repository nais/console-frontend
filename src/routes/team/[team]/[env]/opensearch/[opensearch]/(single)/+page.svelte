<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { page } from '$app/state';
	import { graphql, OpenSearchAccessOrderField } from '$houdini';
	import { actionDisabledReason } from '#lib/domain/access/actionAccess.js';
	import ButtonWithDisabledReason from '#lib/ui/ButtonWithDisabledReason.svelte';
	import { docURL } from '#lib/doc.js';
	import PersistenceActivityCard from '#lib/domain/activity/PersistenceActivityCard.svelte';
	import Labels from '#lib/domain/labels/Labels.svelte';
	import LabelsEditorModal from '#lib/domain/labels/LabelsEditorModal.svelte';
	import type { Label } from '#lib/domain/labels/labels.js';
	import IssueListItem from '#lib/domain/list-items/IssueListItem.svelte';
	import ServiceMaintenanceListItem from '#lib/domain/list-items/ServiceMaintenanceListItem.svelte';
	import WorkloadLink from '#lib/domain/workload/WorkloadLink.svelte';
	import ExternalLink from '#lib/ui/ExternalLink.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import Collection from '#lib/ui/Collection.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import ManifestCard from '#lib/ui/ManifestCard.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import { changeParams } from '#lib/utils/searchparams.js';
	import { Alert, Button, Heading, Table, Tbody, Td, Th, Thead, Tr } from '#lib/shadcn/ui/index.js';
	import { CogRotationIcon, NotePencilIcon, TrashIcon } from '#lib/icons/index.js';
	import type { PageProps } from './$types';

	const runServiceMaintenance = graphql(`
		mutation runOpenSearchMaintenance(
			$serviceName: String!
			$teamSlug: Slug!
			$environmentName: String!
		) {
			startOpenSearchMaintenance(
				input: { serviceName: $serviceName, teamSlug: $teamSlug, environmentName: $environmentName }
			) {
				error
			}
		}
	`);

	let maintenanceError = $state<string | null | undefined>(undefined);
	const runServiceMaintenanceStart = async () => {
		if ($OpenSearchInstance.data) {
			let resp = await runServiceMaintenance.mutate({
				serviceName: $OpenSearchInstance.data.team.environment.openSearch.name,
				teamSlug: $OpenSearchInstance.data.team.slug,
				environmentName:
					$OpenSearchInstance.data.team.environment.openSearch.teamEnvironment.environment.name
			});
			if (resp.errors) {
				maintenanceError = resp.errors.map((e) => e.message).join(', ');
			} else {
				maintenanceError = resp.data?.startOpenSearchMaintenance?.error;
			}
		}
	};

	let { data }: PageProps = $props();
	let { OpenSearchInstance, openSearchAccess, teamSlug } = $derived(data);

	let labelsModalOpen = $state(false);

	const updateOpenSearchLabels = graphql(`
		mutation updateOpenSearchLabels(
			$name: String!
			$team: Slug!
			$env: String!
			$labels: [ResourceLabelInput!]
			$memory: OpenSearchMemory!
			$tier: OpenSearchTier!
			$storageGB: Int!
			$version: OpenSearchMajorVersion!
		) {
			updateOpenSearch(
				input: {
					name: $name
					teamSlug: $team
					environmentName: $env
					labels: $labels
					memory: $memory
					tier: $tier
					storageGB: $storageGB
					version: $version
				}
			) {
				openSearch {
					id
					labels {
						key
						value
					}
				}
			}
		}
	`);

	const saveLabels = async (labels: Label[]) => {
		const instance = $OpenSearchInstance.data?.team.environment.openSearch;
		if (!instance) return;
		await updateOpenSearchLabels.mutate({
			name: instance.name,
			team: teamSlug,
			env: instance.teamEnvironment.environment.name,
			labels,
			memory: instance.memory,
			tier: instance.tier,
			storageGB: instance.storageGB,
			version: instance.version.desiredMajor
		});
		if ($updateOpenSearchLabels.errors) return;
		labelsModalOpen = false;
	};

	let tableSort = $derived({
		orderBy: $OpenSearchInstance.variables?.orderBy?.field,
		direction: $OpenSearchInstance.variables?.orderBy?.direction
	});

	const tableSortChange = (key: string) => {
		if (key === tableSort.orderBy) {
			const direction = tableSort.direction === 'ASC' ? 'DESC' : 'ASC';
			tableSort.direction = direction;
		} else {
			tableSort.orderBy =
				OpenSearchAccessOrderField[key as keyof typeof OpenSearchAccessOrderField];
			tableSort.direction = 'ASC';
		}

		changeParams(
			{
				direction: tableSort.direction,
				field: tableSort.orderBy || OpenSearchAccessOrderField.WORKLOAD
			},
			{
				noScroll: true
			}
		);
	};

	const isManagedByConsole = $derived(
		!$OpenSearchInstance.data?.team.environment.openSearch.name.startsWith(
			`opensearch-${teamSlug}-`
		)
	);
</script>

{#if $OpenSearchInstance.errors}
	<GraphErrors errors={$OpenSearchInstance.errors} />
{:else if $OpenSearchInstance.data}
	{const instance = $derived($OpenSearchInstance.data.team.environment.openSearch)}
	{const mandatoryServiceMaintenanceUpdates = $derived(
		instance.maintenance.updates.nodes.filter((x) => !!x?.deadline)
	)}
	{const nonMandatoryServiceMaintenanceUpdates = $derived(
		instance.maintenance.updates.nodes.filter((x) => !x?.deadline)
	)}

	<div class="layout-two-column">
		<div class="content">
			{#if !isManagedByConsole}
				<Alert variant="warning">
					This OpenSearch instance is managed outside Console.<br />
					To migrate this instance to Console, see the
					<ExternalLink href={docURL('/persistence/opensearch/how-to/migrate-to-console/')}>
						Nais documentation
					</ExternalLink>.
					<br /><br />This will be automatically done on the 9th of September.
				</Alert>
			{/if}
			{#if isManagedByConsole}
				<div class="detail-actions">
					<ButtonWithDisabledReason
						as="a"
						variant="danger"
						size="small"
						href="{consoleBase}/team/{page.params.team}/{page.params.env}/opensearch/{page.params
							.opensearch}/delete"
						icon={TrashIcon}
						reason={actionDisabledReason(openSearchAccess, 'opensearches.delete')}
					>
						Delete
					</ButtonWithDisabledReason>
				</div>
			{/if}

			<section aria-labelledby="settings-heading">
				<div class="section-header">
					<Heading as="h2" id="settings-heading" size="medium">Settings</Heading>
					{#if isManagedByConsole}
						<ButtonWithDisabledReason
							as="a"
							variant="secondary"
							size="small"
							href="{consoleBase}/team/{page.params.team}/{page.params.env}/opensearch/{page.params
								.opensearch}/edit"
							icon={NotePencilIcon}
							reason={actionDisabledReason(openSearchAccess, 'opensearches.update')}
						>
							Edit
						</ButtonWithDisabledReason>
					{/if}
				</div>
				<dl class="settings-list">
					<dt>State</dt>
					<dd>{instance.state}</dd>
					<dt>Tier</dt>
					<dd>{instance.tier}</dd>
					<dt>Memory</dt>
					<dd>{instance.memory}</dd>
					<dt>Storage</dt>
					<dd>{instance.storageGB}GB</dd>
					{#if instance.httpMaxContentLength}
						<dt>HTTP max content length</dt>
						<dd>{instance.httpMaxContentLength}</dd>
					{/if}
					{#if instance.indicesQueryBoolMaxClauseCount}
						<dt>Boolean query max clause count</dt>
						<dd>{instance.indicesQueryBoolMaxClauseCount}</dd>
					{/if}
					<dt>Shard indexing pressure</dt>
					<dd>{instance.shardIndexingPressureEnabled ? 'Enabled' : 'Disabled'}</dd>
					{#if instance.shardIndexingPressureEnabled}
						<dt>Shard indexing pressure mode</dt>
						<dd>{instance.shardIndexingPressureEnforced ? 'Enforced' : 'Shadow'}</dd>
					{/if}
					<dt>Version</dt>
					<dd>{instance.version.actual ?? 'Unknown'}</dd>
					{#if instance.maintenance && instance.maintenance.window}
						<dt>Maintenance day</dt>
						<dd>{instance.maintenance.window.dayOfWeek}</dd>
						<dt>Maintenance time</dt>
						<dd>{instance.maintenance.window.timeOfDay.slice(0, -3)}</dd>
					{/if}
				</dl>
			</section>

			<section aria-labelledby="access-heading">
				<Heading as="h2" id="access-heading" size="medium" spacing>
					OpenSearch Instance Access List
				</Heading>

				{#if instance.access.edges.length > 0}
					<div class="table-scroll" role="region" aria-label="OpenSearch access list">
						<Table
							size="small"
							sort={{
								orderBy: tableSort.orderBy || OpenSearchAccessOrderField.WORKLOAD,
								direction: tableSort.direction === 'ASC' ? 'ascending' : 'descending'
							}}
							onsortchange={tableSortChange}
						>
							<Thead>
								<Tr>
									<Th sortable={true} sortKey={OpenSearchAccessOrderField.WORKLOAD}>Workload</Th>
									<Th sortable={true} sortKey={OpenSearchAccessOrderField.ACCESS}>Access level</Th>
									<Th>Type</Th>
								</Tr>
							</Thead>
							<Tbody>
								{#each instance.access.edges as edge (edge)}
									{const access = $derived(edge.node)}
									<Tr>
										<Td>
											<WorkloadLink workload={access.workload} />
										</Td>
										<Td><code>{access.access}</code></Td>
										<Td>{access.workload.__typename}</Td>
									</Tr>
								{/each}
							</Tbody>
						</Table>
					</div>
					{#if instance.access.pageInfo.hasPreviousPage || instance.access.pageInfo.hasNextPage}
						<Pagination
							page={instance.access.pageInfo}
							loaders={{
								loadPreviousPage: () => {
									OpenSearchInstance.loadPreviousPage();
								},
								loadNextPage: () => {
									OpenSearchInstance.loadNextPage();
								}
							}}
						/>
					{/if}
				{:else}
					<p>No workloads with configured access</p>
				{/if}
			</section>

			<section aria-labelledby="issues-heading">
				<Heading as="h2" id="issues-heading" size="medium" spacing>Issues</Heading>
				<Collection headerless>
					{#each $OpenSearchInstance.data.team.environment.openSearch.issues.edges as edge (edge.node.id)}
						<IssueListItem item={edge.node} />
					{:else}
						<EmptyState title="No issues found" />
					{/each}
				</Collection>
			</section>

			{#if maintenanceError}
				<Alert variant="error">
					{maintenanceError}
				</Alert>
			{/if}

			{#if mandatoryServiceMaintenanceUpdates.length > 0 || nonMandatoryServiceMaintenanceUpdates.length > 0}
				<section aria-labelledby="maintenance-heading">
					<div class="service-maintenance-list-heading">
						<Heading as="h2" id="maintenance-heading" size="medium">Pending maintenance</Heading>

						{#if maintenanceError === ''}
							<Button icon={CogRotationIcon} variant="secondary" size="small" disabled>
								Maintenance running
							</Button>
						{:else}
							<ButtonWithDisabledReason
								icon={CogRotationIcon}
								variant="secondary"
								size="small"
								onclick={runServiceMaintenanceStart}
								reason={actionDisabledReason(openSearchAccess, 'opensearches.maintenance.start')}
							>
								Run all maintenance
							</ButtonWithDisabledReason>
						{/if}
					</div>
					<Collection>
						{#each mandatoryServiceMaintenanceUpdates.concat(nonMandatoryServiceMaintenanceUpdates) as u, index (index)}
							<ServiceMaintenanceListItem
								title={u?.title ?? 'Missing title'}
								description={u?.description ?? 'Missing description'}
								start_at={u?.startAt}
								deadline={!!u?.deadline}
							/>
						{/each}
					</Collection>
				</section>
			{/if}
		</div>

		<div class="layout-sidebar">
			<ManifestCard
				title="Use this OpenSearch"
				manifest={`spec:\n  openSearch:\n    instance: ${instance.name.replace(`opensearch-${teamSlug}-`, '')}`}
			/>

			<Labels labels={instance.labels ?? []} onEdit={() => (labelsModalOpen = true)} />
			<PersistenceActivityCard resourceType="opensearch" resource={instance} />
		</div>
	</div>

	{#if labelsModalOpen}
		<LabelsEditorModal
			access={{
				targetID: instance.id,
				permission: 'opensearches.update',
				scope: 'for these labels'
			}}
			labels={instance.labels}
			title="Edit OpenSearch labels"
			errors={$updateOpenSearchLabels.errors}
			onsave={saveLabels}
			onclose={() => (labelsModalOpen = false)}
		/>
	{/if}
{/if}

<style>
	.content {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-24);
		min-width: 0;
	}

	.section-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--nais-space-8);
		margin-bottom: var(--nais-space-16);
	}

	.service-maintenance-list-heading {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		margin-bottom: var(--nais-space-16);
		gap: var(--nais-space-4);
		flex-wrap: wrap;
	}

	@media (max-width: 767px) {
		.service-maintenance-list-heading {
			flex-direction: column;
		}
	}
</style>
