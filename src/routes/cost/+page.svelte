<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { page } from '$app/state';
	import { OrderDirection, TeamOrderField } from '$houdini';
	import ChartBoundary from '#lib/chart/ChartBoundary.svelte';
	import LegendWrapper, { legendSnippet } from '#lib/chart/LegendWrapper.svelte';
	import type { LegendContext } from '#lib/chart/LegendWrapperData.svelte';
	import { createEuroAxis, serviceColor } from '#lib/chart/util.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import IconLabel from '#lib/ui/IconLabel.svelte';
	import { urlToOrderDirection, urlToOrderField } from '#lib/ui/OrderByMenu.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import Time from '#lib/ui/Time.svelte';
	import { euroTooltipFormatter, euroValueFormatter } from '#lib/utils/formatters.js';
	import { changeParams } from '#lib/utils/searchparams.js';
	import {
		BodyLong,
		Heading,
		Loader,
		Table,
		Tbody,
		Td,
		Th,
		Thead,
		ToggleGroup,
		ToggleGroupItem,
		Tr,
		type TableSortState
	} from '#lib/shadcn/ui/index.js';
	import { PersonGroupIcon } from '#lib/icons/index.js';
	import { sum } from 'd3-array';
	import { format } from 'date-fns';
	import { accessor, BarChart, findRelatedData, Tooltip } from 'layerchart';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let { TenantCost, CostMonthly, interval } = $derived(data);
	let legendContext = $state<LegendContext>();

	const currentOrderField = $derived(
		urlToOrderField(TeamOrderField, TeamOrderField.ACCUMULATED_COST, page.url)
	);

	const currentOrderDirection = $derived(urlToOrderDirection(page.url, OrderDirection.DESC));

	const tableSortState = $derived.by((): TableSortState => ({
		orderBy: currentOrderField,
		direction: currentOrderDirection === OrderDirection.ASC ? 'ascending' : 'descending'
	}));

	const handleSortChange = (key: string) => {
		const nextDirection =
			currentOrderField === key
				? currentOrderDirection === OrderDirection.ASC
					? OrderDirection.DESC
					: OrderDirection.ASC
				: key === TeamOrderField.SLUG
					? OrderDirection.ASC
					: OrderDirection.DESC;

		changeParams(
			{
				sort: `${key}-${nextDirection}`,
				after: '',
				before: ''
			},
			{ noScroll: true }
		);
	};

	const allServicesSeries = $derived.by(() => {
		if (!$CostMonthly.data?.costMonthlySummary.series) return [];
		const mp = $CostMonthly.data.costMonthlySummary.series.reduce((acc, item) => {
			item.services.forEach((service) => {
				acc.set(service.service, service.cost);
			});
			return acc;
		}, new Map<string, number>());

		return Array.from(mp.keys())
			.sort((a, b) => {
				const aVal = mp.get(a) || 0;
				const bVal = mp.get(b) || 0;
				return bVal - aVal;
			})
			.reverse()
			.map((key) => ({
				key,
				color: serviceColor(key)
			}));
	});

	const tenantCostData = $derived.by(() => {
		if (!$CostMonthly.data?.costMonthlySummary?.series) return [];
		return $CostMonthly.data.costMonthlySummary.series.map((item) => ({
			date: item.date,
			...Object.fromEntries(item.services.map((s) => [s.service, s.cost]))
		}));
	});
	const euroAxis = $derived(
		createEuroAxis(
			$CostMonthly.data?.costMonthlySummary.series.reduce(
				(max, item) =>
					Math.max(
						max,
						item.services
							.filter((service) => !legendContext?.hiddenKeys.has(service.service))
							.reduce((total, service) => total + Math.abs(service.cost), 0)
					),
				0
			) ?? 0
		)
	);

	function formatDate(value: Date): string {
		if (!value) return '';
		return format(value, 'yyyy-MM-dd');
	}

	function sortedPayload(
		payload: { color?: string; name?: string; key: string; value?: number }[]
	) {
		return payload.toSorted((a, b) => {
			// Place items without value at the end
			if (!a.value) {
				return 1;
			}
			if (!b.value) {
				return -1;
			}
			return (b.value ?? 0) - (a.value ?? 0);
		});
	}
</script>

<div class="page">
	<div class="container">
		<Heading as="h1" size="large">Tenant Cost</Heading>
		<GraphErrors errors={$TenantCost.errors} />
		<GraphErrors errors={$CostMonthly.errors} />
		<div class="wrapper">
			<section class="graph" aria-labelledby="cost-by-service-heading">
				<div class="heading">
					<div class="content">
						<Heading as="h2" spacing id="cost-by-service-heading">Cost by Service</Heading>
						<BodyLong>
							Service cost distribution for <strong>{page.data.tenantName?.toUpperCase()}</strong>.
							Some services are missing cost data. Figures are based on data from Google Cloud and
							Aiven. The current month includes data up to
							{#if $CostMonthly.data?.costMonthlySummary?.series && $CostMonthly.data.costMonthlySummary.series.length > 0 && $CostMonthly.data.costMonthlySummary.series.at(-1)?.date}
								<strong>
									<Time time={$CostMonthly.data.costMonthlySummary.series.at(-1)?.date as Date} />
								</strong>
							{/if}.
						</BodyLong>
					</div>
					<ToggleGroup
						value={interval}
						onchange={(interval) => changeParams({ interval }, { noScroll: true })}
					>
						{#each ['5y', '3y', '1y', '6m'] as interval (interval)}
							<ToggleGroupItem value={interval}>{interval}</ToggleGroupItem>
						{/each}
					</ToggleGroup>
				</div>
				{#if $CostMonthly.fetching && !$CostMonthly.data}
					<div
						class="loading-centered"
						role="status"
						aria-label="Loading chart"
						style="height: 500px;"
					>
						<Loader size="3xlarge" />
					</div>
				{:else if $CostMonthly.data}
					<ChartBoundary>
						<LegendWrapper height="500px" onContextReady={(ctx) => (legendContext = ctx)}>
							<BarChart
								legend={legendSnippet}
								padding={{ top: 24, bottom: 24, left: euroAxis.paddingLeft, right: 40 }}
								data={tenantCostData}
								x="date"
								series={allServicesSeries}
								seriesLayout="stack"
								props={{
									xAxis: {
										format: formatDate
									},
									yAxis: { format: euroAxis.format }
								}}
							>
								{#snippet tooltip({ context })}
									<Tooltip.Root>
										{#snippet children({ data })}
											{const visibleSeries = $derived(context.series.visibleSeries)}
											{const payload = $derived(
												context.tooltipState.series.map((s) => ({
													key: s.key,
													name: s.label ?? s.key,
													color: s.color,
													value: s.value
												}))
											)}
											{const total = $derived(
												sum(visibleSeries, (s) => {
													const seriesTooltipData = s.data
														? findRelatedData(s.data, data, context.x)
														: data;
													const valueAccessor = accessor(s.value ?? (s.data ? context.y : s.key));
													return valueAccessor(seriesTooltipData);
												})
											)}
											<Tooltip.Header value={data.date} format={formatDate} />
											<Tooltip.List>
												{#each sortedPayload(payload) as p, i (p.key ?? i)}
													<Tooltip.Item label={p.name} color={p.color} valueAlign="right">
														{#if p.value && p.value > 0}
															{euroTooltipFormatter(p.value)}
															({((p.value / total) * 100).toFixed(1)}%)
														{:else}
															<span style="opacity:0.5;">{euroValueFormatter(0)}</span>
														{/if}
													</Tooltip.Item>
												{/each}
												{#if payload.length > 1}
													<Tooltip.Separator />
													<Tooltip.Item
														label="total"
														value={total}
														format={euroTooltipFormatter}
														valueAlign="right"
													/>
												{/if}
											</Tooltip.List>
										{/snippet}
									</Tooltip.Root>
								{/snippet}
							</BarChart>
						</LegendWrapper>
					</ChartBoundary>
				{:else}
					<BodyLong>No cost data available.</BodyLong>
				{/if}
			</section>
			<section aria-labelledby="team-cost-heading">
				<Heading as="h2" spacing id="team-cost-heading">Team Cost last 12 months</Heading>
				<BodyLong spacing>
					This table shows the cost for each team over the last 12 months. The cost is aggregated
					from all services used by the team.
				</BodyLong>

				<div class="table-scroll">
					<Table size="small" sort={tableSortState} onsortchange={handleSortChange}>
						<Thead>
							<Tr>
								<Th sortable sortKey={TeamOrderField.SLUG}>Team</Th>
								<Th sortable sortKey={TeamOrderField.ACCUMULATED_COST} align="right">
									Cost (12 months)
								</Th>
							</Tr>
						</Thead>
						<Tbody>
							{#if !$TenantCost.fetching}
								{#each $TenantCost.data?.teams.edges ?? [] as { node: team } (team.slug)}
									<Tr>
										<Td>
											<IconLabel
												label={team.slug}
												href="{consoleBase}/team/{team.slug}/cost"
												icon={PersonGroupIcon}
											/>
										</Td>
										<Td align="right">
											{euroValueFormatter(team.cost.monthlySummary.sum, {
												maximumFractionDigits: 0
											})}
										</Td>
									</Tr>
								{/each}
							{:else}
								<Tr>
									<Td colspan={2}>
										<div class="loading-centered" role="status" aria-label="Loading">
											<Loader size="3xlarge" />
										</div>
									</Td>
								</Tr>
							{/if}
						</Tbody>
					</Table>
				</div>
				<Pagination
					page={$TenantCost.data?.teams.pageInfo}
					fetching={$TenantCost.fetching}
					loaders={{
						loadPreviousPage: () =>
							changeParams(
								{
									after: '',
									before: $TenantCost.data?.teams.pageInfo.startCursor ?? ''
								},
								{ noScroll: true }
							),
						loadNextPage: () =>
							changeParams(
								{
									after: $TenantCost.data?.teams.pageInfo.endCursor ?? '',
									before: ''
								},
								{ noScroll: true }
							)
					}}
				/>
			</section>
		</div>
	</div>
</div>

<style>
	.container {
		margin-top: var(--spacing-layout);
		display: flex;
		flex-direction: column;
		gap: var(--spacing-layout);
	}
	.wrapper {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-layout);
	}

	section.graph {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-16);
	}

	.heading {
		display: flex;
		justify-content: space-between;
		align-items: flex-end;
		gap: var(--spacing-layout);
		padding-bottom: var(--spacing-layout);
	}

	.content {
		max-width: 80ch;
	}

	/* Mobile responsive styles */
	@media (max-width: 767px) {
		.heading {
			flex-direction: column;
			align-items: flex-start;
			gap: var(--nais-space-16);
		}

		.content {
			max-width: 100%;
		}
	}
</style>
