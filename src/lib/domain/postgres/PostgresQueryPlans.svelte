<script lang="ts">
	import { onMount } from 'svelte';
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
	let controller: AbortController | undefined;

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

<section class="plans" aria-labelledby="{uid}-heading">
	<Heading as="h2" size="medium" id="{uid}-heading">Query plans</Heading>
	<BodyShort>
		Logged executions taking at least one second, newest first. SQL text and plans may contain
		sensitive values. Only measurements present in the log are shown.
	</BodyShort>
	{#if !autoExplain}
		<Alert variant="info">
			Automatic query plan logging is configured off. Historical plans may still be available.
			Enable it in Edit to collect new plans; both enabling and disabling require a rolling restart.
		</Alert>
	{/if}
	<div class="controls">
		<Select label="Time period" bind:value={minutes} onchange={() => void load()}>
			<option value="15">Last 15 minutes</option>
			<option value="60">Last hour</option>
			<option value="360">Last 6 hours</option>
			<option value="1440">Last 24 hours</option>
			<option value="10080">Last 7 days</option>
		</Select>
		<Button type="button" variant="secondary" {loading} onclick={() => void load()}>Refresh</Button>
	</div>
	{#if error}<Alert variant="error">{error}</Alert>{/if}
	{#each warnings as warning (warning)}<Alert variant="warning">{warning}</Alert>{/each}
	<div aria-busy={loading}>
		{#if loading && !entries.length}
			<BodyShort role="status">Loading query plans...</BodyShort>
		{:else if !entries.length && !error}
			<BodyShort>
				No query plans found in this time period. This does not confirm whether logging is active:
				the restart may still be pending, no queries may have reached the threshold, or logs may no
				longer be retained.
			</BodyShort>
		{:else if entries.length}
			<div class="table-scroll">
				<Table size="small" aria-label="Logged query plans">
					<Thead>
						<Tr>
							<Th scope="col">Time</Th>
							<Th scope="col">Query</Th>
							<Th scope="col">Duration</Th>
							<Th scope="col"><span class="aksel-sr-only">Details</span></Th>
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
									{row.plan
										? `${row.plan.durationMs.toLocaleString('en-GB', { maximumFractionDigits: 3 })} ms`
										: 'N/A'}
								</Td>
								<Td>
									<Button
										type="button"
										variant="tertiary"
										size="small"
										aria-expanded={expanded === index}
										aria-controls={expanded === index ? `${uid}-plan-${index}` : undefined}
										onclick={() => (expanded = expanded === index ? undefined : index)}
									>
										{expanded === index ? 'Hide' : row.plan ? 'View plan' : 'View log'}
									</Button>
								</Td>
							</Tr>
							{#if expanded === index}
								<Tr>
									<Td colspan={4}>
										<div class="details" id="{uid}-plan-{index}">
											{#if row.plan}
												<SectionBoundary
													message="This query plan could not be displayed. Use the original log."
												>
													<PostgresQueryPlan plan={row.plan} />
												</SectionBoundary>
											{:else}
												<Alert variant="warning">{row.error}</Alert>
											{/if}
											<ReadMore header="Original log" size="small">
												<CopyButton
													copyText={row.entry.message}
													text="Copy original log"
													size="xsmall"
												/>
												<pre>{row.entry.message}</pre>
											</ReadMore>
										</div>
									</Td>
								</Tr>
							{/if}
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
</section>

<style>
	.plans,
	.details {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--nais-space-16);
		min-width: 0;
	}

	.controls {
		display: flex;
		align-items: flex-end;
		flex-wrap: wrap;
		gap: var(--nais-space-16);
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
	}

	pre {
		margin: 0;
	}
</style>
