<script lang="ts">
	import { BodyShort, Button, CopyButton, Heading, ReadMore } from '#lib/shadcn/ui/index.js';
	import { XMarkIcon } from '#lib/icons/index.js';
	import { metricFields, type QueryPlanMetric } from './queryPlans.js';
	import {
		formatPlanDuration,
		formatPlanNumber,
		type AnalyzedPlanStep
	} from './queryPlanAnalysis.js';

	let { node, onclose }: { node: AnalyzedPlanStep; onclose: () => void } = $props();
	const uid = $props.id();
	const groups: { title: string; fields: QueryPlanMetric[] }[] = [
		{
			title: 'Execution timing',
			fields: ['Actual Startup Time', 'Actual Total Time', 'Actual Loops']
		},
		{
			title: 'Rows',
			fields: [
				'Actual Rows',
				'Plan Rows',
				'Rows Removed by Filter',
				'Rows Removed by Join Filter',
				'Rows Removed by Index Recheck'
			]
		},
		{ title: 'Planner estimates', fields: ['Startup Cost', 'Total Cost', 'Plan Width'] },
		{
			title: 'Buffers and I/O',
			fields: [
				'Shared Hit Blocks',
				'Shared Read Blocks',
				'Shared Dirtied Blocks',
				'Shared Written Blocks',
				'Local Hit Blocks',
				'Local Read Blocks',
				'Local Dirtied Blocks',
				'Local Written Blocks',
				'Temp Read Blocks',
				'Temp Written Blocks',
				'I/O Read Time',
				'I/O Write Time',
				'Shared I/O Read Time',
				'Shared I/O Write Time',
				'Temp I/O Read Time',
				'Temp I/O Write Time'
			]
		},
		{
			title: 'Sort and hash',
			fields: [
				'Sort Space Used',
				'Hash Batches',
				'Original Hash Batches',
				'Peak Memory Usage',
				'Disk Usage'
			]
		},
		{ title: 'Parallel execution', fields: ['Workers Planned', 'Workers Launched'] }
	];
	let sections = $derived(
		groups
			.map((group) => ({
				...group,
				fields: group.fields.filter((field) => node.step.values[field] !== undefined)
			}))
			.filter((group) => group.fields.length)
	);
	let rawJson = $derived(
		JSON.stringify(
			Object.fromEntries(Object.entries(node.step.raw).filter(([key]) => key !== 'Plans')),
			null,
			2
		)
	);
</script>

<section class="step-inspector" aria-labelledby="{uid}-heading">
	<div class="inspector-header">
		<Heading as="h4" size="small" id="{uid}-heading">
			<span class="sr-only">Selected step:</span>
			{node.step.operation}
		</Heading>
		<Button
			size="xsmall"
			variant="tertiary"
			icon={XMarkIcon}
			aria-label="Close details"
			onclick={onclose}
		/>
	</div>
	{#if node.context}<p class="context">{node.context}</p>{/if}
	{#if node.step.values['Actual Loops'] === 0}
		<BodyShort>
			This step was never executed. Zero rows here do not indicate an estimation error.
		</BodyShort>
	{:else if node.accumulatedMs !== undefined}
		<div class="timing">
			<strong>{formatPlanDuration(node.accumulatedMs)}</strong>
			<span>Inclusive time × loops</span>
		</div>
	{:else}
		<BodyShort size="small">
			Accumulated timing is unavailable. Both per-loop time and loop count are required.
		</BodyShort>
	{/if}
	<dl class="primary-measurements">
		<dt>Loops</dt>
		<dd>
			{node.step.values['Actual Loops'] === undefined
				? '—'
				: formatPlanNumber(node.step.values['Actual Loops'])}
		</dd>
		<dt>Actual rows / loop</dt>
		<dd>
			{node.step.values['Actual Rows'] === undefined
				? '—'
				: formatPlanNumber(node.step.values['Actual Rows'])}
		</dd>
		<dt>Estimated rows / loop</dt>
		<dd>
			{node.step.values['Plan Rows'] === undefined
				? '—'
				: formatPlanNumber(node.step.values['Plan Rows'])}
		</dd>
	</dl>
	{#if node.parallel}
		<BodyShort size="small">
			Parallel activity may overlap. Worker measurements are not added to node totals.
		</BodyShort>
	{/if}
	{#if node.rowDifference}
		<p class="row-observation" title={node.rowDifference.description}>{node.rowDifference.label}</p>
	{/if}
	<div class="secondary-measurements">
		{#if node.step.details.length}
			<ReadMore header="Operation details" size="small">
				<dl class="conditions">
					{#each node.step.details as detail (detail.label)}
						<dt>{detail.label}</dt>
						<dd><code>{detail.value}</code></dd>
					{/each}
				</dl>
			</ReadMore>
		{/if}
		{#each sections as group (group.title)}
			<ReadMore header={group.title} size="small">
				<dl class="measurements">
					{#each group.fields as field (field)}
						<dt>{metricFields[field]}</dt>
						<dd>
							{field.endsWith('Time')
								? String(node.step.values[field])
								: formatPlanNumber(node.step.values[field]!)}
						</dd>
					{/each}
				</dl>
				{#if group.title === 'Planner estimates'}
					<BodyShort size="small">
						Cost is a planner estimate in arbitrary units, not milliseconds.
					</BodyShort>
				{:else if group.title === 'Rows' && node.cardinalityCaveat === 'bitmap'}
					<BodyShort size="small">
						BitmapAnd and BitmapOr report zero actual rows because of PostgreSQL instrumentation
						limitations. No cardinality comparison is made.
					</BodyShort>
				{:else if group.title === 'Rows' && node.cardinalityCaveat === 'merge-rescan'}
					<BodyShort size="small">
						The inner input of a merge join can count repeated emissions of the same rows. No
						cardinality comparison is made.
					</BodyShort>
				{:else if group.title === 'Rows' && node.earlyStop}
					<BodyShort size="small">
						This branch may have stopped early. Output counts need not match full-execution
						estimates.
					</BodyShort>
				{:else if group.title === 'Execution timing'}
					<BodyShort size="small">
						Time per loop × loops, including inputs. Not self time or statement wall-clock time.
					</BodyShort>
				{:else if group.title === 'Buffers and I/O'}
					<BodyShort size="small">
						Block counts include inputs and must not be summed across the tree. Shared reads do not
						necessarily reach physical disk.
					</BodyShort>
				{/if}
			</ReadMore>
		{/each}
		<ReadMore header="All captured step fields" size="small">
			<CopyButton copyText={rawJson} text="Copy step JSON" size="xsmall" />
			<pre>{rawJson}</pre>
		</ReadMore>
	</div>
</section>

<style>
	.step-inspector {
		display: grid;
		gap: var(--nais-space-8);
		align-content: start;
		min-width: 0;
		padding: var(--nais-space-16);
	}
	.secondary-measurements {
		display: grid;
		gap: 0;
	}
	.secondary-measurements :global(.sh-readmore-btn) {
		padding-block: var(--nais-space-2);
	}
	.secondary-measurements :global(.sh-readmore-content) {
		color: var(--foreground);
	}
	.inspector-header {
		display: flex;
		justify-content: space-between;
		gap: var(--nais-space-8);
		align-items: start;
	}
	p {
		margin: 0;
	}
	code,
	pre {
		font-family: var(--sh-font-family-mono);
		overflow-wrap: anywhere;
		white-space: pre-wrap;
	}
	.timing strong {
		font-size: var(--sh-font-size-title);
		font-weight: var(--sh-font-weight-semibold);
	}
	.timing {
		display: grid;
		font-size: var(--sh-font-size-sm);
		font-variant-numeric: tabular-nums;
	}
	.context {
		overflow-wrap: anywhere;
		font-size: var(--sh-font-size-sm);
	}
	.row-observation {
		border-left: var(--nais-space-2) solid var(--warning);
		padding-left: var(--nais-space-12);
	}
	dl {
		margin: var(--nais-space-8) 0 0;
	}
	dt {
		font-size: var(--sh-font-size-sm);
	}
	dd {
		margin: 0;
		font-variant-numeric: tabular-nums;
		overflow-wrap: anywhere;
	}
	.conditions {
		display: grid;
		gap: var(--nais-space-4);
	}
	.conditions dt {
		font-weight: var(--sh-font-weight-semibold);
	}
	.conditions dd + dt {
		margin-top: var(--nais-space-8);
	}
	.measurements,
	.primary-measurements {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: var(--nais-space-8) var(--nais-space-16);
		margin-bottom: var(--nais-space-12);
		font-size: var(--sh-font-size-sm);
	}
	.measurements dd,
	.primary-measurements dd {
		text-align: right;
	}
	pre {
		padding: var(--nais-space-12);
		background: var(--card);
		border-radius: var(--nais-radius-4);
	}
</style>
