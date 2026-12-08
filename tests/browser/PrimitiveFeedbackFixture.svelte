<script lang="ts">
	import Loader from '../../src/lib/shadcn/ui/Loader.svelte';
	import ErrorSummary from '../../src/lib/shadcn/ui/ErrorSummary.svelte';
	import AddToFavorites from '../../src/lib/ui/AddToFavorites.svelte';
	import ErrorIndicator from '../../src/lib/ui/ErrorIndicator.svelte';
	import StateIndicator from '../../src/routes/(console)/team/[team]/[env]/postgres/[postgres]/(single)/StateIndicator.svelte';
	import {
		Button,
		Heading,
		Modal,
		StatusIndicator,
		Tag,
		Td,
		Th,
		Theme,
		Tooltip,
		Tr
	} from '@nais/ui';
	import ActionMenu from '../../src/lib/shadcn/ui/ActionMenu.svelte';
	import ActionMenuItem from '../../src/lib/shadcn/ui/ActionMenuItem.svelte';
	import JobRunListItem from '../../src/lib/domain/list-items/JobRunListItem.svelte';
	import FavoritesListItem from '../../src/lib/domain/list-items/FavoritesListItem.svelte';
	import LogResults from '../../src/lib/domain/logs/LogResults.svelte';
	import LogVolume from '../../src/lib/domain/logs/LogVolume.svelte';
	import Badge from '../../src/lib/shadcn/ui/Badge.svelte';
	import Input from '../../src/lib/shadcn/ui/Input.svelte';
	import Collection from '../../src/lib/ui/Collection.svelte';
	import EmptyState from '../../src/lib/ui/EmptyState.svelte';
	import ExternalLink from '../../src/lib/ui/ExternalLink.svelte';
	import KnownExploitedSummary from '../../src/lib/domain/vulnerability/KnownExploitedSummary.svelte';
	import TeamSummary from '../../src/lib/domain/team/TeamSummary.svelte';
	import ResourceTable from '../../src/lib/ui/ResourceTable.svelte';
	import CostChart from '../../src/lib/chart/CostChart.svelte';
	import CostAreaChart from '../../src/lib/chart/CostAreaChart.svelte';
	import SearchField from '../../src/lib/ui/SearchField.svelte';
	import Time from '../../src/lib/ui/Time.svelte';
	import Meta from '../../src/lib/domain/activity/Meta.svelte';
	import { ToggleGroup, ToggleGroupItem } from '../../src/lib/shadcn/ui/index.js';
	import SbomStatusIcon from '../../src/lib/domain/vulnerability/SbomStatusIcon.svelte';
	import PersistenceItem from '../../src/lib/domain/persistence/PersistenceItem.svelte';
	import StaticUtilizationDonut from '../../src/lib/chart/StaticUtilizationDonut.svelte';
	import type { TeamSummaryCost$result } from '$houdini';
	import { BarChart, Tooltip as ChartTooltip } from 'layerchart';
	import { format } from 'date-fns';
	import { euroTooltipFormatter } from '../../src/lib/utils/formatters.js';

	const sizes = ['3xlarge', '2xlarge', 'xlarge', 'large', 'medium', 'small', 'xsmall'] as const;
	const headingSizes = ['xlarge', 'large', 'medium', 'small', 'xsmall'] as const;
	const statusVariants = ['success', 'warning', 'destructive', 'info'] as const;
	const statusTones = ['success', 'danger', 'warning', 'info', 'neutral'] as const;
	let nestedTheme = $state<'light' | 'dark'>('light');
	let dialogOpen = $state(false);
	let deletedRun = $state('');
	let selectedLogFilter = $state('');
	const showFavoriteDrag = new URLSearchParams(window.location.search).has('favorite-drag');
	const showCostFormatting = new URLSearchParams(window.location.search).has('cost-formatting');
	const showUtilization = new URLSearchParams(window.location.search).has('utilization');
	const showFormErrors = new URLSearchParams(window.location.search).has('form-errors');
	const utilizationCases = [
		{ key: 'zero', value: 0 },
		{ key: 'missing', value: null },
		{ key: 'undefined', value: undefined },
		{ key: 'low', value: 1 },
		{ key: 'partial', value: 50 },
		{ key: 'warning', value: 80 },
		{ key: 'full', value: 100 }
	];

	const costCases = [
		{ key: 'decreasing', sum: 96 },
		{ key: 'threshold', sum: 105 },
		{ key: 'increasing', sum: 106 }
	];

	function costData(currentSum: number): TeamSummaryCost$result {
		const now = new Date();
		return {
			team: {
				cost: {
					daily: {
						series: [
							{ date: new Date(now.getFullYear(), now.getMonth() - 1, 1), sum: 100 },
							{ date: new Date(now.getFullYear(), now.getMonth(), 1), sum: currentSum }
						]
					}
				}
			}
		};
	}
</script>

<main>
	<section aria-label="Time tooltips">
		<Time time={new Date(2020, 0, 2, 15, 4, 5)} distance />
		<Time time="invalid" />
	</section>
	<section aria-label="Interactive time tooltips">
		<Meta
			actor="Fixture user"
			createdAt={new Date(2020, 0, 2, 15, 4, 5)}
			mode="sidebar"
			link={{
				teamSlug: 'feedback-fixture',
				resourceType: 'APP',
				activityType: 'APPLICATION_UPDATED',
				id: 'fixture-entry'
			}}
		/>
		<ToggleGroup label="Switch instance group" value="current">
			<ToggleGroupItem value="current">Current group</ToggleGroupItem>
			<Time time={new Date(2020, 0, 3, 15, 4, 5)} distance>
				{#snippet trigger(timestamp)}
					<ToggleGroupItem value="previous">Previous group {@render timestamp()}</ToggleGroupItem>
				{/snippet}
			</Time>
		</ToggleGroup>
		<Button>After instance groups</Button>
	</section>
	{#if showFormErrors}
		<ErrorSummary errors={[]} />
		<ErrorSummary
			heading="Error creating team"
			errors={[{ message: 'Team slug is not available.' }]}
		/>
		<ErrorSummary
			heading="Multiple submission errors"
			errors={[
				{ message: 'Team slug is not available.' },
				{ message: 'The Slack channel is invalid or could not be found in your workspace.' }
			]}
		/>
	{/if}
	{#if showUtilization}
		<section data-testid="utilization-gauges" aria-label="Utilization gauges">
			{#each utilizationCases as utilization (utilization.key)}
				<div data-testid="utilization-{utilization.key}">
					<StaticUtilizationDonut value={utilization.value} label="CPU" />
				</div>
			{/each}
		</section>
	{/if}
	{#if showCostFormatting}
		<!-- Same stacked chart and custom tooltip primitives as /cost. -->
		<div data-testid="cost-bar" style="height: var(--utilization-chart-height)">
			<BarChart
				data={[
					{ date: new Date(2026, 9, 1), compute: 100, storage: 0.1 },
					{ date: new Date(2026, 10, 1), compute: 120, storage: 0.2 }
				]}
				x="date"
				series={[{ key: 'compute' }, { key: 'storage' }]}
				seriesLayout="stack"
			>
				{#snippet tooltip({ context })}
					<ChartTooltip.Root>
						{#snippet children({ data })}
							<ChartTooltip.Header
								value={data.date}
								format={(value: Date) => format(value, 'yyyy-MM-dd')}
							/>
							<ChartTooltip.List>
								{#each context.tooltipState.series as item (item.key)}
									<ChartTooltip.Item
										label={item.label ?? item.key}
										color={item.color}
										value={item.value}
										format={euroTooltipFormatter}
									/>
								{/each}
								<ChartTooltip.Separator />
								<ChartTooltip.Item
									label="total"
									value={data.compute + data.storage}
									format={euroTooltipFormatter}
								/>
							</ChartTooltip.List>
						{/snippet}
					</ChartTooltip.Root>
				{/snippet}
			</BarChart>
		</div>
		<div data-testid="cost-area-legend">
			<CostAreaChart
				data={[
					{
						date: new Date(2026, 9, 1),
						'Compute Engine': 20,
						'Cloud Storage': 0.0002,
						'Secret Manager': -0.000002
					},
					{
						date: new Date(2026, 9, 2),
						'Compute Engine': 80,
						'Cloud Storage': 0.0008,
						'Secret Manager': -0.000008
					},
					{
						date: new Date(2026, 9, 3),
						'Compute Engine': 100,
						'Cloud Storage': 0.001,
						'Secret Manager': -0.00001
					}
				]}
			/>
		</div>
		{#each [1, 1000, 1000000, 0.001, 0.00001] as maximum (maximum)}
			<div data-testid="cost-area-{maximum}">
				<CostAreaChart
					data={[
						{ date: new Date(2026, 9, 1), Service: maximum * 0.2 },
						{ date: new Date(2026, 9, 2), Service: maximum * 0.8 },
						{ date: new Date(2026, 9, 3), Service: maximum }
					]}
				/>
			</div>
		{/each}
		<div class="cost-line-fixture" data-testid="cost-line" style="height: 300px">
			<CostChart
				class="cost-line-inner"
				data={[
					{ date: new Date(2026, 9, 1), cost: 0.0024 },
					{ date: new Date(2026, 9, 2), cost: 0.0024 },
					{ date: new Date(2026, 9, 3), cost: 0.0024 }
				]}
				dateField="date"
				valueField="cost"
			/>
		</div>
	{/if}
	{#if showFavoriteDrag}
		<FavoritesListItem path="/team/drag-fixture" />
	{/if}
	<LogResults
		entries={[
			{
				timestamp: '1793360657408654616',
				message: 'Tooltip regression log',
				labels: {
					detected_level: 'info',
					k8s_node_name: 'node-with-a-long-name-for-horizontal-scrolling-regression',
					service_name: 'fixture-app'
				}
			}
		]}
		wrap={false}
		oldestFirst={false}
		onfilter={(filter) => (selectedLogFilter = `${filter.name}${filter.operator}${filter.value}`)}
	/>
	<output aria-label="Selected log filter">{selectedLogFilter}</output>
	<LogVolume
		buckets={[{ start: 1793360600000, end: 1793360660000, count: 42 }]}
		onselect={() => {}}
	/>
	<Collection title="Job runs" count={1}>
		<JobRunListItem
			run={{
				id: 'fixture-run-id',
				name: 'fixture-run',
				startTime: null,
				duration: 82,
				status: { state: 'SUCCEEDED', message: 'Succeeded' },
				trigger: { type: 'AUTOMATIC', actor: null },
				instances: { pageInfo: { totalCount: 0 } }
			}}
			jobPath="/team/feedback-fixture/dev/job/fixture"
			ondelete={(name) => (deletedRun = name)}
		/>
	</Collection>
	<output aria-label="Run selected for deletion">{deletedRun}</output>
	<Collection title="Activity tooltip regression">
		<Tooltip content="Kubernetes audit">
			<span>Audit event</span>
		</Tooltip>
	</Collection>
	<AddToFavorites path="/team/feedback-fixture" />
	{#each sizes as size (size)}
		<Loader {size} title={`Loading ${size}`} />
	{/each}
	<Loader title="Styled loading" size="large" style="color: var(--info)" />
	<section aria-label="Readable controls">
		<Input ariaLabel="Readability search" placeholder="Search resources" />
		<span data-testid="critical-dot"><StatusIndicator tone="danger" compact /></span>
		{#each statusVariants as variant (variant)}
			<Badge {variant} size="sm">{variant} badge</Badge>
			<Tag variant={variant === 'destructive' ? 'error' : variant} size="small">{variant} tag</Tag>
		{/each}
		<Badge variant="env-dev" size="sm" mono>dev-gcp</Badge>
		<ResourceTable label="Readability table">
			{#snippet header()}<Th>Resource</Th><Th>Last updated</Th>{/snippet}
			<Tr>
				<Td>Example resource</Td>
				<Td><span class="table-meta">Recently updated</span></Td>
			</Tr>
		</ResourceTable>
	</section>
	<section aria-label="Status indicators">
		{#each statusTones as tone (tone)}
			<span data-testid={`status-${tone}`}>
				<StatusIndicator {tone} label={`${tone} status`} />
			</span>
			<span data-testid={`compact-status-${tone}`}>
				<StatusIndicator {tone} compact />
			</span>
		{/each}
		{#each ['AVAILABLE', 'DEGRADED', 'UNKNOWN', 'PROGRESSING'] as state (state)}
			<span data-testid={`postgres-${state}`}><StateIndicator {state} /></span>
		{/each}
		<span data-testid="error-indicator"><ErrorIndicator label="Navigation error" /></span>
	</section>
	<section aria-label="Token sizing">
		<SearchField label="Token search" value="cache" />
		<span data-testid="sbom-size">
			<SbomStatusIcon indicator="no-sbom" label="No SBOM available" />
		</span>
		<div class="table-scroll" data-testid="persistence-size">
			<PersistenceItem persistence={{ __typename: 'Valkey', name: 'Example cache' }} />
		</div>
		<div data-testid="loading-card">
			<TeamSummary teamSlug="token-fixture" loading />
		</div>
	</section>
	{#each headingSizes as size (size)}
		<Heading as="h2" {size} spacing>{size} heading</Heading>
	{/each}
	<Theme theme="light" data-testid="light-reference">Light reference</Theme>
	<Theme theme="dark" data-testid="dark-parent">
		<Theme data-testid="inherited-dark">Inherited dark theme</Theme>
		<Theme theme={nestedTheme} data-testid="nested-theme">
			<Theme data-testid="inherited-theme">Inherited nested theme</Theme>
			<Theme theme="dark" data-testid="nested-dark">Explicit dark descendant</Theme>
			<ActionMenu>
				{#snippet trigger(props)}<Button {...props}>Nested theme actions</Button>{/snippet}
				<ActionMenuItem>Nested theme action</ActionMenuItem>
			</ActionMenu>
			<Button onclick={() => (dialogOpen = true)}>Open themed dialog</Button>
			<Modal bind:open={dialogOpen} header="Themed dialog">
				<Button onclick={() => (nestedTheme = nestedTheme === 'light' ? 'dark' : 'light')}>
					Toggle dialog theme
				</Button>
				<Tooltip content="Dialog tooltip">
					<Button>Dialog tooltip target</Button>
				</Tooltip>
			</Modal>
		</Theme>
	</Theme>
	<section aria-label="Cost sparklines">
		{#each costCases as costCase (costCase.key)}
			<div data-testid={`cost-${costCase.key}`}>
				<TeamSummary teamSlug="cost-fixture" costData={costData(costCase.sum)} />
			</div>
		{/each}
	</section>
	<section aria-label="Known exploitation">
		<KnownExploitedSummary knownExploited={31} urgentCount={2} />
		<KnownExploitedSummary knownExploited={31} urgentCount={2} compact />
	</section>
	<Collection title="Cloud SQL" count={0}>
		<EmptyState
			title="No Cloud SQL instances found."
			description="Cloud SQL instances provide managed relational databases in the cloud."
		>
			<ExternalLink href="https://docs.nais.io/persistence/cloudsql">
				Learn more about Cloud SQL in Nais and how to get started.
			</ExternalLink>
		</EmptyState>
	</Collection>
	<Collection title="Applications" count={0}>
		<EmptyState title="No applications found." />
	</Collection>
	<Collection title="Jobs" count={0}>
		<EmptyState title="No jobs match your filters." />
	</Collection>
	<section aria-labelledby="resource-issues-heading">
		<Heading as="h2" id="resource-issues-heading">Issues</Heading>
		<Collection headerless>
			<EmptyState title="No issues found" />
		</Collection>
	</section>
</main>

<style>
	.cost-line-fixture :global(.cost-line-inner) {
		height: 100%;
	}
</style>
