<script lang="ts">
	import PrioritySignals from '#lib/domain/vulnerability/priority/PrioritySignals.svelte';
	import V0sCveTeamScope from '#lib/domain/vulnerability/V0sCveTeamScope.svelte';
	import FindingFilters from '#lib/domain/vulnerability/FindingFilters.svelte';
	import {
		findingSelection,
		type FindingSelection
	} from '#lib/domain/vulnerability/findingFilters.js';
	import CollapsibleSidebar from '#lib/ui/CollapsibleSidebar.svelte';
	import ListFilters from '#lib/ui/ListFilters.svelte';
	import SurfaceCard from '#lib/ui/SurfaceCard.svelte';
	import { FunnelIcon } from '#lib/icons/index.js';
	import {
		v0sCveCursorParams,
		v0sCveHref,
		v0sCveOrder,
		v0sCvePageParams,
		v0sCveSortParams,
		v0sCveTeamScope
	} from '#lib/domain/vulnerability/v0sCve.js';
	import { Alert, Button, Heading, Table, Tbody, Td, Th, Thead, Tr } from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { OrderDirection, VulnerabilityOverviewOrderField } from '$houdini/graphql/enums';
	import Pagination from '#lib/ui/Pagination.svelte';
	import { numberFormatter } from '#lib/utils/formatters.js';
	import { changeParams } from '#lib/utils/searchparams.js';
	import { page } from '$app/state';

	import type { PageProps } from './$types';

	const { data }: PageProps = $props();
	const headingId = $props.id();
	const store = $derived(data.V0sCveList);
	const connection = $derived($store?.data?.vulnerabilityFindings.vulnerabilities);
	const coverage = $derived($store?.data?.vulnerabilityFindings.summary.coverage);
	const pageInfo = $derived(connection?.pageInfo);
	const orderBy = $derived(v0sCveOrder(page.url));
	let pending = $state(false);
	let failed = $state(false);
	let filtersOpen = $state(false);
	let filterRevision = $state(0);
	const selection = $derived(findingSelection(page.url.searchParams));

	async function navigate(params: Record<string, string>) {
		if (pending) return;
		pending = true;
		failed = false;
		try {
			await changeParams(params, { noScroll: true, keepFocus: true });
		} catch {
			failed = true;
			filterRevision += 1;
		} finally {
			pending = false;
		}
	}

	function filter(next: FindingSelection) {
		return navigate({
			...Object.fromEntries(v0sCveCursorParams.map((key) => [key, ''])),
			severity: next.severities.join(','),
			onlyKnownExploited: next.onlyKnownExploited ? 'true' : '',
			onlyWithFix: next.onlyWithFix ? 'true' : ''
		});
	}

	function sort(key: string) {
		return navigate(v0sCveSortParams(page.url, key));
	}

	function loadPage(direction: 'next' | 'previous') {
		if (!pageInfo) return;
		const cursor = direction === 'next' ? pageInfo.endCursor : pageInfo.startCursor;
		return navigate(v0sCvePageParams(direction, cursor));
	}
</script>

<div class="layout-two-column v0s-layout">
	<section aria-labelledby={headingId} aria-busy={pending || $store?.fetching} class="v0s-list">
		<Heading as="h2" id={headingId}>
			CVE Database {connection ? `(${numberFormatter(connection.pageInfo.totalCount)})` : ''}
		</Heading>
		<div class="controls">
			<V0sCveTeamScope />
			<button
				type="button"
				class="sidebar-toggle"
				aria-expanded={filtersOpen}
				onclick={() => (filtersOpen = !filtersOpen)}
			>
				<FunnelIcon aria-hidden="true" />
				Filters
			</button>
		</div>
		<GraphErrors errors={$store?.errors} />
		{#if failed}<Alert variant="error">Could not update the CVE list. Try again.</Alert>{/if}
		{#if connection && !$store?.errors?.length}
			{#if coverage && coverage.scanned < coverage.totalWorkloads}
				<Alert variant="warning">
					Scan coverage is incomplete. Results only reflect available scans.
				</Alert>
			{/if}
			{#if connection.nodes.length}
				<div class="table-scroll">
					<Table
						size="small"
						style="table-layout: fixed; width: 100%;"
						sort={{
							orderBy: orderBy.field,
							direction: orderBy.direction === OrderDirection.ASC ? 'ascending' : 'descending'
						}}
						onsortchange={sort}
					>
						<colgroup>
							<col class="identifier-column" />
							<col class="title-column" />
							<col class="severity-column" />
							<col class="signals-column" />
							<col class="workloads-column" />
						</colgroup>
						<Thead>
							<Tr>
								<Th sortable sortKey={VulnerabilityOverviewOrderField.IDENTIFIER}>Identifier</Th>
								<Th>Title</Th>
								<Th sortable sortKey={VulnerabilityOverviewOrderField.SEVERITY}>Severity</Th>
								<Th>Threat signals</Th>
								<Th sortable sortKey={VulnerabilityOverviewOrderField.AFFECTED_WORKLOAD_COUNT}
									>Affected workloads</Th
								>
							</Tr>
						</Thead>
						<Tbody>
							{#each connection.nodes as entry (entry.vulnerabilityIdentifier)}
								<Tr>
									<Td
										><a
											href="/vulnerabilities/{encodeURIComponent(
												entry.vulnerabilityIdentifier
											)}{v0sCveTeamScope(page.url) ? '?myTeams=true' : ''}"
											>{entry.vulnerabilityIdentifier}</a
										></Td
									>
									<Td><span class="cve-title">{entry.vulnerability?.title || '—'}</span></Td>
									<Td><span class="severity-badge {entry.severity}">{entry.severity}</span></Td>
									<Td
										><PrioritySignals
											hasKevEntry={entry.vulnerability?.knownExploited ?? false}
											epssScore={entry.vulnerability?.epss?.score ?? null}
											showHelpText={false}
										/></Td
									>
									<Td>{numberFormatter(entry.affectedWorkloadCount)}</Td>
								</Tr>
							{/each}
						</Tbody>
					</Table>
				</div>
			{:else}
				<p>
					{connection.pageInfo.totalCount
						? 'No CVEs on this page.'
						: coverage && coverage.scanned < coverage.totalWorkloads
							? 'No matching CVEs found in available scans.'
							: 'No CVEs found.'}
				</p>
			{/if}
			<Pagination
				page={pageInfo}
				fetching={pending || $store?.fetching}
				loaders={{
					loadNextPage: () => loadPage('next'),
					loadPreviousPage: () => loadPage('previous')
				}}
			/>
		{:else if $store?.errors?.length && v0sCveCursorParams.some( (param) => page.url.searchParams.has(param) )}
			<div>
				<Button variant="secondary" size="small" href={v0sCveHref(page.url, null)}
					>First page</Button
				>
			</div>
		{/if}
	</section>
	<CollapsibleSidebar bind:open={filtersOpen}>
		<SurfaceCard title="Filters">
			{#key filterRevision}
				<ListFilters>
					<FindingFilters {selection} disabled={pending} onchange={filter} />
				</ListFilters>
			{/key}
		</SurfaceCard>
	</CollapsibleSidebar>
</div>

<style>
	.v0s-layout {
		margin-top: var(--spacing-layout);
	}
	.v0s-list {
		display: grid;
		min-width: 0;
		gap: var(--nais-space-16);
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: var(--nais-space-8);
	}

	.identifier-column {
		width: 24ch;
	}

	.title-column {
		width: 60ch;
	}

	.severity-column {
		width: 18ch;
	}

	.signals-column {
		width: 26ch;
	}

	.workloads-column {
		width: 26ch;
	}

	.cve-title {
		overflow-wrap: anywhere;
	}
</style>
