<script lang="ts">
	import { onMount, tick } from 'svelte';
	import {
		Alert,
		BodyShort,
		Button,
		CopyButton,
		Heading,
		ReadMore,
		Select,
		Table,
		Tbody,
		Td,
		Th,
		Thead,
		Tr
	} from '#lib/shadcn/ui/index.js';
	import SectionBoundary from '#lib/ui/SectionBoundary.svelte';
	import {
		fetchLogPage,
		logDate,
		resolveLogRange,
		type LogEntry,
		type LogRange
	} from '#lib/domain/logs/loki.js';
	import { parseQueryPlan, queryPlansLogQuery } from './queryPlans.js';
	import PostgresQueryPlan from './PostgresQueryPlan.svelte';
	import { formatPlanDuration } from './queryPlanAnalysis.js';
	import { ArrowLeftIcon } from '#lib/icons/index.js';

	let {
		team,
		environment,
		tenant,
		name,
		postgresId,
		autoExplain
	}: {
		team: string;
		environment: string;
		tenant: string;
		name: string;
		postgresId: string;
		autoExplain: boolean;
	} = $props();

	const uid = $props.id();
	const query = $derived(queryPlansLogQuery(team, environment, tenant, name));
	let minutes = $state('15');
	let entries: LogEntry[] = $state.raw([]);
	let rows = $derived(entries.map((entry) => ({ entry, ...parseQueryPlan(entry.message) })));
	let loading = $state(true);
	let error = $state('');
	let warnings: string[] = $state([]);
	let nextEnd = $state<string>();
	let range = $state.raw<LogRange>();
	let expanded = $state<number>();
	let inspected = $derived(expanded === undefined ? undefined : rows[expanded]);
	let element: HTMLElement | undefined;
	let inspection = $state<HTMLDivElement>();
	let controller: AbortController | undefined;

	async function inspect(index: number) {
		expanded = index;
		await tick();
		inspection?.focus();
	}

	async function back() {
		const index = expanded;
		expanded = undefined;
		await tick();
		element?.querySelector<HTMLButtonElement>(`[data-execution="${index}"]`)?.focus();
	}

	async function load(older = false) {
		if (older && (!range || !nextEnd || loading)) return;
		controller?.abort();
		const request = new AbortController();
		controller = request;
		loading = true;
		error = '';
		if (!older) {
			entries = [];
			warnings = [];
			nextEnd = undefined;
			expanded = undefined;
		}
		try {
			if (!older) range = resolveLogRange(Number(minutes), '', '');
			const requestedRange = range;
			const end = older ? nextEnd : requestedRange?.end;
			if (!requestedRange || !end) throw new Error('Choose a time period to load query plans.');
			const result = await fetchLogPage({
				query,
				start: requestedRange.start,
				end,
				limit: 50,
				postgresId,
				signal: request.signal
			});
			if (request.signal.aborted) return;
			entries = older ? [...entries, ...result.entries] : result.entries;
			nextEnd = result.nextEnd;
			warnings = [...new Set([...warnings, ...result.warnings])];
		} catch (cause) {
			if (request.signal.aborted) return;
			error = cause instanceof Error ? cause.message : 'Query plans could not be loaded.';
		} finally {
			if (!request.signal.aborted) loading = false;
		}
	}

	onMount(() => {
		void load();
		return () => controller?.abort();
	});
</script>

<section
	class="plans"
	bind:this={element}
	aria-labelledby={inspected ? undefined : `${uid}-heading`}
	aria-label={inspected ? 'Query plans' : undefined}
>
	{#if !inspected}
		<Heading as="h2" size="medium" id="{uid}-heading">Query plans</Heading>
		<BodyShort>
			Logged executions taking at least one second, newest first. SQL text and plans may contain
			sensitive values. Only measurements present in the log are shown.
		</BodyShort>
	{/if}
	{#if !autoExplain && !inspected}
		<Alert variant="info">
			Automatic query plan logging is configured off. Historical plans may still be available.
			Enable it in Edit to collect new plans; both enabling and disabling require a rolling restart.
		</Alert>
	{/if}
	{#if inspected}
		<div
			class="inspection"
			bind:this={inspection}
			tabindex="-1"
			role="group"
			aria-label="Selected query execution"
		>
			<div class="inspection-navigation">
				<Button variant="tertiary" size="small" icon={ArrowLeftIcon} onclick={() => void back()}>
					Back to executions
				</Button>
				<time datetime={logDate(inspected.entry.timestamp).toISOString()}>
					{logDate(inspected.entry.timestamp).toLocaleString('en-GB')}
				</time>
			</div>
			{#if inspected.plan}
				{#key inspected.entry}
					<SectionBoundary message="This query plan could not be displayed. Use the original log.">
						<PostgresQueryPlan plan={inspected.plan} />
					</SectionBoundary>
				{/key}
			{:else}<Alert variant="warning">{inspected.error}</Alert>{/if}
			<ReadMore header="Raw execution data" size="small">
				{#if inspected.plan}
					<ReadMore header="Execution metadata" size="small">
						<dl class="settings-list">
							<dt>Logged duration</dt>
							<dd>{formatPlanDuration(inspected.plan.durationMs, true)}</dd>
							{#if inspected.plan.database !== undefined}<dt>Database</dt>
								<dd>{inspected.plan.database}</dd>{/if}
							{#if inspected.plan.user !== undefined}<dt>User</dt>
								<dd>{inspected.plan.user}</dd>{/if}
							{#if inspected.plan.queryId !== undefined}<dt>Query ID</dt>
								<dd>{inspected.plan.queryId}</dd>{/if}
						</dl>
					</ReadMore>
					<ReadMore header="Plan JSON" size="small">
						<CopyButton copyText={inspected.plan.json} text="Copy plan JSON" size="xsmall" />
						<pre>{inspected.plan.json}</pre>
					</ReadMore>
				{/if}
				<ReadMore header="Original log" size="small">
					<CopyButton copyText={inspected.entry.message} text="Copy original log" size="xsmall" />
					<pre>{inspected.entry.message}</pre>
				</ReadMore>
			</ReadMore>
		</div>
	{:else}
		<div class="controls">
			<Select label="Time period" bind:value={minutes} onchange={() => void load()}>
				<option value="15">Last 15 minutes</option>
				<option value="60">Last hour</option>
				<option value="360">Last 6 hours</option>
				<option value="1440">Last 24 hours</option>
				<option value="10080">Last 7 days</option>
			</Select>
			<Button type="button" variant="secondary" {loading} onclick={() => void load()}>
				Refresh
			</Button>
		</div>
		{#if error}<Alert variant="error">{error}</Alert>{/if}
		{#each warnings as warning (warning)}<Alert variant="warning">{warning}</Alert>{/each}
		<div class="results" aria-busy={loading}>
			{#if loading && !entries.length}
				<BodyShort role="status">Loading query plans...</BodyShort>
			{:else if !entries.length && !error}
				<BodyShort>
					No query plans found in this time period. This does not confirm whether logging is active:
					the restart may still be pending, no queries may have reached the threshold, or logs may
					no longer be retained.
				</BodyShort>
			{:else if entries.length}
				<div class="table-scroll">
					<Table size="small" aria-label="Logged query plans">
						<Thead>
							<Tr>
								<Th scope="col">Time</Th>
								<Th scope="col">Query</Th>
								<Th scope="col">Duration</Th>
								<Th scope="col"><span class="sr-only">Details</span></Th>
							</Tr>
						</Thead>
						<Tbody>
							{#each rows as row, index (index)}
								<Tr>
									<Td>
										<time datetime={logDate(row.entry.timestamp).toISOString()}>
											{logDate(row.entry.timestamp).toLocaleString('en-GB')}
										</time>
									</Td>
									<Td><code class="sql">{row.plan?.sql ?? 'Query plan unavailable'}</code></Td>
									<Td>
										<span
											title={row.plan ? formatPlanDuration(row.plan.durationMs, true) : undefined}
										>
											{row.plan ? formatPlanDuration(row.plan.durationMs) : '—'}
										</span>
									</Td>
									<Td>
										<Button
											type="button"
											variant="tertiary"
											size="small"
											data-execution={index}
											onclick={() => void inspect(index)}
										>
											{row.plan ? 'View plan' : 'View log'}
										</Button>
									</Td>
								</Tr>
							{/each}
						</Tbody>
					</Table>
				</div>
			{/if}
		</div>
		{#if nextEnd}
			<Button type="button" variant="secondary" {loading} onclick={() => void load(true)}>
				Load older plans
			</Button>
		{/if}
	{/if}
</section>

<style>
	.plans,
	.inspection {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--nais-space-16);
		min-width: 0;
	}

	.inspection-navigation {
		display: flex;
		justify-content: space-between;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--nais-space-12);
	}

	.inspection:focus-visible {
		outline: var(--nais-space-2) solid var(--ring);
		outline-offset: var(--nais-space-4);
	}

	.controls {
		display: flex;
		align-items: flex-end;
		flex-wrap: wrap;
		gap: var(--nais-space-16);
	}

	.results {
		min-width: 0;
	}

	.table-scroll {
		position: relative;
	}

	pre,
	code {
		font-family: var(--sh-font-family-mono);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.sql {
		display: block;
		max-width: 60ch;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	pre {
		margin: 0;
	}
</style>
