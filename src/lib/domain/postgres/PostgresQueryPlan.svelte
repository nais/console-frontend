<script lang="ts">
	import { untrack } from 'svelte';
	import { BodyShort, CopyButton, Heading, ReadMore } from '#lib/shadcn/ui/index.js';
	import type { QueryPlan, QueryPlanStep } from './queryPlans.js';

	let { plan }: { plan: QueryPlan } = $props();
	const uid = $props.id();
</script>

{#snippet step(item: QueryPlanStep, depth: number)}
	{let open = $state(untrack(() => depth === 0))}
	{const title = $derived(
		[
			item.operation,
			...item.details
				.filter((detail) => detail.label === 'Table' || detail.label === 'Index')
				.map((detail) => detail.value)
		].join(' ')
	)}
	<ReadMore header={title} size="small" bind:open>
		{#if open}
			<div class="step">
				<dl class="settings-list">
					{#each item.details as detail (detail.label)}
						<dt>{detail.label}</dt>
						<dd><code>{detail.value}</code></dd>
					{/each}
					{#each item.metrics as metric (metric.label)}
						<dt>{metric.label}</dt>
						<dd>{metric.value.toLocaleString('en-GB', { maximumFractionDigits: 3 })}</dd>
					{/each}
				</dl>
				{#if item.children.length}
					<ul aria-label="Child steps">
						{#each item.children as child, index (index)}
							<li>{@render step(child, depth + 1)}</li>
						{/each}
					</ul>
				{/if}
			</div>
		{/if}
	</ReadMore>
{/snippet}

<section class="plan" aria-labelledby="{uid}-heading">
	<Heading as="h3" size="small" id="{uid}-heading">Query plan</Heading>
	<dl class="settings-list">
		<dt>Total duration</dt>
		<dd>{plan.durationMs.toLocaleString('en-GB', { maximumFractionDigits: 3 })} ms</dd>
		{#if plan.database !== undefined}
			<dt>Database</dt>
			<dd>{plan.database}</dd>
		{/if}
		{#if plan.user !== undefined}
			<dt>User</dt>
			<dd>{plan.user}</dd>
		{/if}
		{#if plan.queryId !== undefined}
			<dt>Query ID</dt>
			<dd><code>{plan.queryId}</code></dd>
		{/if}
	</dl>
	<div class="query-header">
		<Heading as="h4" size="xsmall">SQL</Heading>
		<CopyButton copyText={plan.sql} text="Copy SQL" size="xsmall" />
	</div>
	<pre>{plan.sql}</pre>
	<Heading as="h4" size="xsmall">Execution steps</Heading>
	<BodyShort size="small">
		Rows and step timings are per loop. Parent timings include child steps and must not be added
		together. Missing measurements are not shown.
	</BodyShort>
	<div class="tree">
		{@render step(plan.step, 0)}
	</div>
	<ReadMore header="Plan JSON" size="small">
		<CopyButton copyText={plan.json} text="Copy plan JSON" size="xsmall" />
		<pre>{plan.json}</pre>
	</ReadMore>
</section>

<style>
	.plan,
	.step {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--nais-space-16);
		min-width: 0;
		color: var(--foreground);
	}

	.query-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--nais-space-8);
		flex-wrap: wrap;
	}

	pre,
	code {
		font-family: var(--sh-font-family-mono);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	pre {
		margin: 0;
		padding: var(--nais-space-12);
		background: var(--background-subtle);
		border-radius: var(--nais-radius-8);
	}

	ul {
		list-style: none;
		padding: 0;
		margin: 0;
		display: grid;
		gap: var(--nais-space-8);
	}

	.tree {
		overflow-x: auto;
	}
</style>
