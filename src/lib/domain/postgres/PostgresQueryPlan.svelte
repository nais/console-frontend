<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { SvelteMap, SvelteSet } from 'svelte/reactivity';
	import Highlight from 'svelte-highlight/Highlight.svelte';
	import { sql } from 'svelte-highlight/languages';
	import {
		Alert,
		BodyShort,
		Button,
		CopyButton,
		Heading,
		ReadMore,
		Tooltip
	} from '#lib/shadcn/ui/index.js';
	import {
		ChevronDownIcon,
		ChevronRightIcon,
		InformationIcon,
		TimerIcon,
		ArrowsUpDownIcon,
		ArrowCirclepathIcon,
		DatabaseIcon,
		BucketIcon,
		FunnelIcon,
		CheckmarkIcon
	} from '#lib/icons/index.js';
	import type { QueryPlanStep, QueryPlan } from './queryPlans.js';
	import {
		analyzeQueryPlan,
		formatPlanDuration,
		formatPlanNumber as number,
		type AnalyzedPlanStep,
		type PlanFinding
	} from './queryPlanAnalysis.js';
	import PostgresPlanStepDetails from './PostgresPlanStepDetails.svelte';

	let { plan }: { plan: QueryPlan } = $props();
	const uid = $props.id();
	let element: HTMLElement | undefined;
	let analysis = $derived(analyzeQueryPlan(plan));
	let selectedId = $state<string | undefined>(untrack(() => analysis.primaryFindings[0]?.nodeId));
	let selected = $derived(selectedId ? analysis.byId.get(selectedId) : undefined);
	let hasTimings = $derived(analysis.nodes.some((node) => node.accumulatedMs !== undefined));
	let diagnostics = $derived.by(() => {
		const grouped = new SvelteMap<string, PlanFinding[]>();
		for (const finding of analysis.findings) {
			const observations = grouped.get(finding.nodeId);
			if (observations) observations.push(finding);
			else grouped.set(finding.nodeId, [finding]);
		}
		return grouped;
	});
	let rowFindings = $derived(
		new Set(
			analysis.findings
				.filter((finding) => finding.kind === 'rows')
				.map((finding) => finding.nodeId)
		)
	);
	let timingFindings = $derived(
		new Set(
			analysis.findings
				.filter((finding) => ['time', 'repeated'].includes(finding.kind))
				.map((finding) => finding.nodeId)
		)
	);
	const findingIcons = {
		time: TimerIcon,
		repeated: ArrowCirclepathIcon,
		rows: ArrowsUpDownIcon,
		reads: DatabaseIcon,
		temp: BucketIcon,
		spill: BucketIcon,
		batches: DatabaseIcon,
		filter: FunnelIcon
	};
	let sqlOpen = $state(false);
	let planningMs = $derived(
		typeof plan.raw['Planning Time'] === 'number' &&
			Number.isFinite(plan.raw['Planning Time']) &&
			plan.raw['Planning Time'] >= 0
			? plan.raw['Planning Time']
			: undefined
	);
	const collapsed = new SvelteSet(
		untrack(() =>
			analysis.nodes
				.filter(
					(node) =>
						analysis.nodes.length > 20 &&
						node.depth >= 3 &&
						node.step.children.length &&
						!selectedId?.startsWith(`${node.id}.`)
				)
				.map((node) => node.id)
		)
	);

	function summary(finding: PlanFinding) {
		const node = analysis.byId.get(finding.nodeId)!;
		const values = node.step.values;
		switch (finding.kind) {
			case 'time':
				return {
					label: 'Measured time',
					value: formatPlanDuration(node.accumulatedMs!),
					evidence: `${formatPlanDuration(values['Actual Total Time']!)} / loop · ${number(values['Actual Loops']!)} loop${values['Actual Loops'] === 1 ? '' : 's'}`
				};
			case 'rows':
				return {
					label: 'Row estimation',
					value: node.rowDifference!.label,
					evidence: `${number(values['Actual Rows']!)} actual · ${number(values['Plan Rows']!)} estimated / loop`
				};
			case 'repeated':
				return {
					label: 'Repeated work',
					value: `${number(values['Actual Loops']!)} loops`,
					evidence: `${formatPlanDuration(node.accumulatedMs!)} inclusive time`
				};
			case 'spill': {
				const space = values['Sort Space Used'] ?? values['Disk Usage'];
				return {
					label: 'Disk-backed work',
					value: space === undefined ? 'Recorded' : `${number(space)} kB`,
					evidence: 'Disk-backed work recorded'
				};
			}
			case 'batches':
				return {
					label: 'Hash batches',
					value: number(values['Hash Batches']!),
					evidence: 'Multiple batches recorded'
				};
			case 'filter':
				return {
					label: 'Rows filtered / loop',
					value: number(values['Rows Removed by Filter']!),
					evidence: 'Recorded rows removed per loop'
				};
			case 'reads':
				return {
					label: 'Shared reads',
					value: `${number(values['Shared Read Blocks']!)} blocks`,
					evidence: 'Includes input operations'
				};
			case 'temp':
				return {
					label: 'Temporary writes',
					value: `${number(values['Temp Written Blocks']!)} blocks`,
					evidence: 'Recorded temporary block writes'
				};
		}
	}
	function measurementDescription(node: AnalyzedPlanStep) {
		const values = node.step.values;
		return [
			`Actual rows per loop: ${values['Actual Rows'] === undefined ? 'not recorded' : number(values['Actual Rows'])}.`,
			`Estimated rows per loop: ${values['Plan Rows'] === undefined ? 'not recorded' : number(values['Plan Rows'])}.`,
			node.accumulatedMs === undefined
				? ''
				: `Accumulated inclusive time: ${formatPlanDuration(node.accumulatedMs, true)}.`
		]
			.filter(Boolean)
			.join(' ');
	}
	function toggle(step: QueryPlanStep) {
		if (collapsed.has(step.id)) collapsed.delete(step.id);
		else {
			collapsed.add(step.id);
			if (selectedId?.startsWith(`${step.id}.`)) selectedId = step.id;
		}
	}
	function collapseAll() {
		for (const node of analysis.nodes) if (node.step.children.length) collapsed.add(node.id);
		selectedId = undefined;
	}
	async function reveal(id: string) {
		let parent = analysis.byId.get(id)?.parentId;
		while (parent) {
			collapsed.delete(parent);
			parent = analysis.byId.get(parent)?.parentId;
		}
		selectedId = id;
		await tick();
		element?.querySelector<HTMLButtonElement>(`[data-plan-node="${id}"]`)?.focus();
	}
	function closeDetails() {
		const id = selectedId;
		selectedId = undefined;
		if (id) element?.querySelector<HTMLButtonElement>(`[data-plan-node="${id}"]`)?.focus();
	}
</script>

{#snippet branch(step: QueryPlanStep)}
	{const node = $derived(analysis.byId.get(step.id)!)}
	{const observations = $derived(diagnostics.get(step.id) ?? [])}
	{const finding = $derived(observations[0])}
	<li>
		<div
			class={[
				'tree-row',
				{
					selected: selectedId === step.id,
					diagnostic: finding !== undefined,
					anomaly: finding?.anomaly
				}
			]}
		>
			{#if node.depth > 0}
				<span
					class="connector"
					style:left="calc(var(--nais-space-12) * {Math.min(node.depth, 6)} - var(--nais-space-6))"
					aria-hidden="true"
				></span>
			{/if}
			{#if step.children.length}
				<span
					class="disclosure"
					style:left="calc(var(--nais-space-12) * {Math.min(node.depth, 6)})"
				>
					<Button
						variant="tertiary-neutral"
						size="xsmall"
						icon={collapsed.has(step.id) ? ChevronRightIcon : ChevronDownIcon}
						aria-label="{collapsed.has(step.id)
							? 'Expand'
							: 'Collapse'} input steps for {node.title}"
						aria-expanded={!collapsed.has(step.id)}
						aria-controls={collapsed.has(step.id) ? undefined : `${uid}-children-${step.id}`}
						onclick={() => toggle(step)}
					/>
				</span>
			{/if}
			<Button
				class="step-select"
				id="{uid}-node-{step.id}"
				variant="tertiary-neutral"
				size="xsmall"
				data-plan-node={step.id}
				aria-label="Inspect {node.title}"
				aria-describedby="{uid}-measurements-{step.id}"
				aria-pressed={selectedId === step.id}
				aria-controls="{uid}-details"
				onclick={() => (selectedId = step.id)}
			>
				<span class="sr-only" id="{uid}-measurements-{step.id}">
					{measurementDescription(node)}
					{#each observations as observation (observation.id)}{observation.title}. {observation.description}
					{/each}
				</span>
				<span class={['step-content', { timed: hasTimings }]}>
					<span
						class="identity"
						style:padding-left="calc(var(--nais-space-12) * {Math.min(node.depth, 6)})"
						title={[node.title, node.relationship, node.context, node.rowDifference?.label]
							.filter(Boolean)
							.join(' · ')}
					>
						{#if finding}
							{const FindingIcon = $derived(findingIcons[finding.kind])}
							<FindingIcon class="diagnostic-marker" aria-hidden="true" />{/if}
						<span class="operation">{step.operation}</span>
						{#if node.relationship && !['Outer', 'Inner'].includes(node.relationship)}
							<span class="relationship">{node.relationship}</span>
						{/if}
						{#if node.depth > 6}<span>Level {node.depth + 1}</span>{/if}
						{#if step.values['Actual Loops'] === 0}<span>Never executed</span>{/if}
						{#if rowFindings.has(node.id) && node.rowDifference}<span class="difference">
								{node.rowDifference.label}
							</span>{/if}
						{#if node.context}<span class="context">{node.context}</span>{/if}
					</span>
					<span class="numeric">
						{step.values['Actual Rows'] === undefined ? '—' : number(step.values['Actual Rows'])}
					</span>
					<span class="numeric">
						{step.values['Plan Rows'] === undefined ? '—' : number(step.values['Plan Rows'])}
					</span>
					{#if hasTimings}
						<span class={['node-timing', { 'timing-finding': timingFindings.has(node.id) }]}>
							<span class="time-track" aria-hidden="true">
								{#if node.accumulatedMs !== undefined && analysis.maxTime > 0}
									<span style:width="{(node.accumulatedMs / analysis.maxTime) * 100}%"></span>
								{/if}
							</span>
							<span
								class="numeric"
								title={node.accumulatedMs === undefined
									? undefined
									: formatPlanDuration(node.accumulatedMs, true)}
							>
								{node.accumulatedMs === undefined ? '—' : formatPlanDuration(node.accumulatedMs)}
							</span>
						</span>
					{/if}
				</span>
			</Button>
		</div>
		{#if step.children.length && !collapsed.has(step.id)}
			<ul id="{uid}-children-{step.id}" aria-label="Input steps for {node.title}">
				{#each step.children as child (child.id)}{@render branch(child)}{/each}
			</ul>
		{/if}
	</li>
{/snippet}

<section class="plan" bind:this={element} aria-labelledby="{uid}-heading">
	<header class="execution-header">
		<div>
			<Heading as="h2" size="medium" id="{uid}-heading">Execution plan</Heading>
			<p class="execution-meta">
				{analysis.nodes.length} operations
				{#if plan.step.values['Actual Rows'] !== undefined}
					· {number(plan.step.values['Actual Rows'])} output rows{plan.step.values[
						'Actual Loops'
					] === 1
						? ''
						: ' / loop'}{/if}
				{#if planningMs !== undefined}
					· Planning {formatPlanDuration(planningMs)}{/if}
			</p>
		</div>
		<div class="logged-duration">
			<strong title={formatPlanDuration(plan.durationMs, true)}>
				{formatPlanDuration(plan.durationMs)}
			</strong>
			<span>Logged duration</span>
		</div>
	</header>
	<div class="sql-box">
		<div class="sql-preview">
			<Highlight language={sql} code={plan.sql} />
		</div>
		<div class="sql-actions">
			<CopyButton copyText={plan.sql} text="Copy" aria-label="Copy SQL" size="xsmall" />
			<Button
				variant="tertiary"
				size="xsmall"
				aria-label="Full SQL"
				aria-expanded={sqlOpen}
				aria-controls={sqlOpen ? `${uid}-sql` : undefined}
				onclick={() => (sqlOpen = !sqlOpen)}
			>
				{sqlOpen ? 'Collapse' : 'Expand'}
			</Button>
		</div>
		{#if sqlOpen}
			<div class="sql-expanded" id="{uid}-sql">
				<Highlight language={sql} code={plan.sql} wrap />
			</div>
		{/if}
	</div>
	{#each plan.warnings as warning (warning)}<Alert variant="warning">{warning}</Alert>{/each}
	{#if analysis.findings.length}
		<div class="observations">
			<div class="diagnostic-summaries" role="group" aria-label="Diagnostic summaries">
				{#each analysis.primaryFindings as finding (finding.id)}
					{const card = $derived(summary(finding))}
					{const FindingIcon = $derived(findingIcons[finding.kind])}
					<Tooltip content={finding.description}>
						{#snippet children({ props })}
							<Button
								{...props}
								class="diagnostic-summary"
								variant="secondary"
								aria-label={finding.title}
								aria-describedby="{uid}-finding-{finding.id}"
								aria-pressed={selectedId === finding.nodeId}
								aria-controls="{uid}-tree {uid}-details"
								onclick={() => void reveal(finding.nodeId)}
							>
								<span class={['summary-content', { anomaly: finding.anomaly }]}>
									<span class="summary-label"><FindingIcon aria-hidden="true" />{card.label}</span>
									<strong class="summary-value">{card.value}</strong>
									<span class="summary-operation">
										{#if selectedId === finding.nodeId}<CheckmarkIcon aria-hidden="true" /><span
												class="sr-only"
											>
												Selected operation:
											</span>{/if}
										{analysis.byId.get(finding.nodeId)!.step.operation}
									</span>
									<span class="summary-evidence">{card.evidence}</span>
								</span>
							</Button>
							<span class="sr-only" id="{uid}-finding-{finding.id}">
								{measurementDescription(analysis.byId.get(finding.nodeId)!)}
								{finding.description}
							</span>
						{/snippet}
					</Tooltip>
				{/each}
			</div>
			<ReadMore header="All observations ({analysis.findings.length})" size="small">
				<ul class="additional-findings">
					{#each analysis.findings as finding (finding.id)}
						<li>
							<Button
								variant="tertiary"
								size="small"
								icon={findingIcons[finding.kind]}
								aria-pressed={selectedId === finding.nodeId}
								aria-controls="{uid}-tree {uid}-details"
								aria-describedby="{uid}-observation-{finding.id}"
								onclick={() => void reveal(finding.nodeId)}
							>
								{finding.title}
							</Button>
							<p id="{uid}-observation-{finding.id}">{finding.description}</p>
						</li>
					{/each}
				</ul>
				<ReadMore header="How observations are selected" size="small">
					<BodyShort size="small">
						Recorded serial timing comes first when it is at least 100 ms and a quarter of the
						largest serial node total. Other evidence is ordered by category and compared only in
						matching units, not with a universal severity score. The three summaries favour
						different nodes and kinds of evidence; all observations remain available in this list.
					</BodyShort>
					<BodyShort size="small">
						A surviving descendant can replace an ancestor timing observation only when it records
						80–100% of that ancestor's accumulated time in a comparable serial scope with equal loop
						counts. Reads and temporary writes require identical counters. Counters are never
						summed. Comparisons do not cross parallel, asynchronous, InitPlan, SubPlan or CTE
						boundaries. Repeated work, spills, hash batches and filters are local evidence and are
						kept separately.
					</BodyShort>
					<BodyShort size="small">
						Row observations require at least a 10× and 1,000-row per-loop difference. Matching row
						observations can be folded through known row-preserving unary operations. Early stopping
						can explain fewer output rows; merge-join inner re-emissions and BitmapAnd/BitmapOr zero
						counts are not ordinary cardinality measurements. These observations do not establish
						stale statistics, self time or an I/O bottleneck.
					</BodyShort>
				</ReadMore>
			</ReadMore>
		</div>
	{:else}
		<BodyShort size="small">
			No observations matched the available measurements. This is not a health assessment.
		</BodyShort>
	{/if}
	<section class="execution-workspace" aria-labelledby="{uid}-steps">
		<div class="workspace-toolbar">
			<Heading as="h3" size="small" id="{uid}-steps">Plan explorer</Heading>
			<div class="tree-controls">
				<CopyButton copyText={plan.json} text="Copy plan as JSON" size="xsmall" />
				<Button variant="tertiary" size="xsmall" onclick={() => collapsed.clear()}>
					Expand all
				</Button>
				<Button variant="tertiary" size="xsmall" onclick={collapseAll}>Collapse all</Button>
			</div>
		</div>
		<div class="workspace">
			<div class="tree-scroll" role="region" aria-label="Execution plan tree">
				<div class={['tree-content', { timed: hasTimings }]}>
					<div class={['columns', { timed: hasTimings }]} aria-hidden="true">
						<span>Operation</span><span>Rows</span><span>Est.</span>{#if hasTimings}<span>
								Inclusive time
							</span>{/if}
					</div>
					<ul class="tree" id="{uid}-tree" aria-labelledby="{uid}-steps">
						{@render branch(plan.step)}
					</ul>
				</div>
			</div>
			<div class="inspector-slot" id="{uid}-details">
				{#if selected}
					{#key selected.id}<PostgresPlanStepDetails node={selected} onclose={closeDetails} />{/key}
				{:else}
					<p class="inspector-empty">Select an operation to inspect its measurements.</p>
				{/if}
			</div>
		</div>
		<footer class="workspace-footer">
			<p>
				{hasTimings
					? 'Inclusive time × loops. Node timings overlap.'
					: 'Per-step timing was not recorded with loop counts.'} Rows are per loop.
			</p>
			<Tooltip
				content="Timing bars show accumulated inclusive node time (time per loop × loops), relative to the largest recorded node total. They are not self time or percentages of statement duration. Parent and child measurements overlap; parallel work may run concurrently. Rows are emitted rows, not rows scanned. The tree shows input relationships, not execution order."
			>
				{#snippet children({ props })}
					<Button
						{...props}
						variant="tertiary"
						size="xsmall"
						icon={InformationIcon}
						aria-label="About plan measurements"
					/>
				{/snippet}
			</Tooltip>
		</footer>
	</section>
</section>

<style>
	.plan {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--nais-space-16);
		min-width: 0;
		container-type: inline-size;
		color: var(--foreground);
	}
	p {
		margin: 0;
	}
	.execution-header {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: var(--nais-space-16);
	}
	.execution-meta {
		margin-top: var(--nais-space-4);
		font-size: var(--sh-font-size-sm);
	}
	.logged-duration {
		display: grid;
		text-align: right;
		flex-shrink: 0;
		font-size: var(--sh-font-size-sm);
	}
	.logged-duration strong {
		font-size: var(--sh-font-size-title);
		line-height: var(--sh-font-line-height-heading-medium);
		font-weight: var(--sh-font-weight-semibold);
		font-variant-numeric: tabular-nums;
	}
	.sql-box {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: var(--nais-space-8);
		align-items: center;
		border: var(--sh-border-width) solid var(--border);
		background: var(--card);
		padding: var(--nais-space-8) var(--nais-space-12);
		border-radius: var(--nais-radius-8);
	}
	.sql-preview {
		font-family: var(--sh-font-family-mono);
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		font-size: var(--sh-font-size-sm);
	}
	.sql-box :global(pre) {
		margin: 0;
		font-family: var(--sh-font-family-mono);
		font-size: var(--sh-font-size-sm);
	}
	.sql-box :global(code.hljs) {
		display: block;
		padding: 0;
		overflow: visible;
		font-family: inherit;
		font-size: inherit;
		background: transparent;
	}
	.sql-preview :global(code.hljs) {
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
	}
	.sql-expanded :global(pre),
	.sql-expanded :global(code.hljs) {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.sql-box :global(:where(.hljs, .hljs span)) {
		color: var(--foreground);
	}
	.sql-box :global(.hljs-keyword) {
		color: var(--info);
	}
	.sql-box :global(.hljs-string) {
		color: var(--success);
	}
	.sql-box :global(.hljs-number),
	.sql-box :global(.hljs-built_in),
	.sql-box :global(.hljs-type) {
		color: var(--warning);
	}
	.sql-box :global(.hljs-comment) {
		font-style: italic;
	}
	.sql-actions,
	.tree-controls {
		display: flex;
		align-items: center;
		gap: var(--nais-space-8);
	}
	.tree-controls {
		flex-wrap: wrap;
	}
	.sql-expanded {
		grid-column: 1 / -1;
		padding: var(--nais-space-12);
		background: var(--background-subtle);
		border-radius: var(--nais-radius-4);
	}
	.diagnostic-summaries {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, calc(var(--nais-space-64) * 3)), 1fr));
		gap: var(--nais-space-12);
	}
	.observations {
		display: grid;
		gap: var(--nais-space-4);
	}
	.observations :global(.sh-readmore-content) {
		color: var(--foreground);
	}
	.additional-findings {
		margin: 0;
		padding: 0;
		list-style: none;
		display: grid;
		gap: var(--nais-space-12);
	}
	.additional-findings p {
		font-size: var(--sh-font-size-sm);
	}
	.diagnostic-summaries :global(.sh-tooltip-anchor) {
		min-width: 0;
	}
	.diagnostic-summaries :global(.diagnostic-summary) {
		width: 100%;
		min-height: calc(var(--nais-space-64) + var(--nais-space-48));
		height: auto;
		padding: var(--nais-space-8) var(--nais-space-16);
		border-color: var(--border);
		box-shadow: none;
		text-align: left;
		color: var(--foreground);
	}
	.diagnostic-summaries :global(.diagnostic-summary[aria-pressed='true']) {
		border-color: var(--info);
		background: var(--info-muted);
	}
	.diagnostic-summaries :global(.diagnostic-summary .sh-ui-btn__label) {
		width: 100%;
		min-width: 0;
	}
	.summary-content {
		display: grid;
		gap: var(--nais-space-2);
		width: 100%;
		min-width: 0;
		line-height: var(--sh-font-line-height-compact);
		font-weight: var(--sh-font-weight-regular);
	}
	.summary-value {
		font-size: var(--sh-font-size-xl);
		line-height: var(--sh-font-line-height-heading-medium);
		font-weight: var(--sh-font-weight-semibold);
	}
	.summary-content.anomaly .summary-value {
		color: var(--warning);
	}
	.summary-operation {
		font-weight: var(--sh-font-weight-semibold);
	}
	.summary-label,
	.summary-operation {
		display: flex;
		align-items: center;
		gap: var(--nais-space-6);
	}
	.summary-content :global(svg) {
		width: var(--nais-space-16);
		height: var(--nais-space-16);
		flex-shrink: 0;
	}
	.summary-content > span,
	.summary-value {
		overflow-wrap: anywhere;
	}
	.summary-evidence {
		font-size: var(--sh-font-size-sm);
	}
	.execution-workspace {
		border: var(--sh-border-width) solid var(--border-strong);
		border-radius: var(--nais-radius-8);
		overflow: hidden;
		background: var(--card);
	}
	.workspace-toolbar {
		display: flex;
		justify-content: space-between;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--nais-space-8);
		padding: var(--nais-space-8) var(--nais-space-16);
		border-bottom: var(--sh-border-width) solid var(--border);
	}
	.workspace {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: stretch;
	}
	.tree-scroll {
		min-width: 0;
		overflow: auto;
		max-height: calc(var(--nais-space-64) * 8);
		contain: inline-size;
	}
	.tree-content {
		min-width: calc(var(--nais-space-64) * 9);
	}
	.tree-content.timed {
		min-width: calc(var(--nais-space-64) * 11);
	}
	.tree,
	.tree ul {
		padding: 0;
		margin: 0;
		list-style: none;
	}
	.tree-row {
		position: relative;
		border-left: var(--nais-space-2) solid transparent;
	}
	.disclosure {
		position: absolute;
		z-index: 1;
		top: var(--nais-space-4);
	}
	.tree-row.selected {
		background: var(--info-muted);
		border-left-color: var(--info);
	}
	.tree-row.diagnostic:not(.selected) {
		background: var(--background-subtle);
	}
	.connector {
		position: absolute;
		top: 0;
		height: 50%;
		width: var(--nais-space-6);
		border-left: var(--sh-border-width) solid var(--border-strong);
		border-bottom: var(--sh-border-width) solid var(--border-strong);
	}
	.tree-row :global(.step-select) {
		width: 100%;
		min-width: 0;
		height: var(--nais-space-40);
		padding: var(--nais-space-4) var(--nais-space-8) var(--nais-space-4) var(--nais-space-32);
		color: var(--foreground);
		text-align: left;
	}
	.tree-row :global(.step-select .sh-ui-btn__label) {
		width: 100%;
		min-width: 0;
	}
	.step-content,
	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 12ch 12ch;
		align-items: center;
		gap: var(--nais-space-12);
		font-size: var(--sh-font-size-sm);
	}
	.step-content {
		width: 100%;
	}
	.step-content.timed,
	.columns.timed {
		grid-template-columns: minmax(0, 1fr) 12ch 12ch minmax(24ch, 28%);
	}
	.columns {
		height: var(--nais-space-40);
		padding: 0 var(--nais-space-8) 0 var(--nais-space-36);
		position: sticky;
		top: 0;
		z-index: 1;
		background: var(--background-subtle);
		border-bottom: var(--sh-border-width) solid var(--border);
	}
	.columns span:not(:first-child),
	.numeric {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.numeric {
		white-space: nowrap;
	}
	.identity {
		display: flex;
		gap: var(--nais-space-6);
		align-items: center;
		min-width: 0;
		overflow: hidden;
		white-space: nowrap;
	}
	.operation {
		font-weight: var(--sh-font-weight-semibold);
		flex-shrink: 0;
	}
	.context {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.relationship,
	.difference {
		flex-shrink: 0;
	}
	.difference {
		color: var(--warning);
	}
	.identity :global(.diagnostic-marker) {
		width: var(--nais-space-14);
		height: var(--nais-space-14);
		flex-shrink: 0;
		color: var(--info);
	}
	.anomaly .identity :global(.diagnostic-marker) {
		color: var(--warning);
	}
	.node-timing {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 12ch;
		gap: var(--nais-space-8);
		align-items: center;
	}
	.time-track {
		display: block;
		height: var(--nais-space-4);
		background: var(--secondary);
		border-radius: var(--nais-radius-4);
	}
	.time-track > span {
		display: block;
		height: 100%;
		background: var(--muted-foreground);
		border-radius: inherit;
	}
	.timing-finding .time-track > span {
		background: var(--info);
	}
	.inspector-slot {
		min-width: 0;
		border-top: var(--sh-border-width) solid var(--border);
	}
	.inspector-empty {
		padding: var(--nais-space-24) var(--nais-space-16);
		font-size: var(--sh-font-size-sm);
	}
	.workspace-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--nais-space-8);
		padding: var(--nais-space-8) var(--nais-space-16);
		border-top: var(--sh-border-width) solid var(--border);
		font-size: var(--sh-font-size-sm);
	}
	@container (min-width: 900px) {
		.workspace {
			grid-template-columns: minmax(0, 1fr) clamp(
					calc(var(--nais-space-64) * 4 + var(--nais-space-24)),
					30%,
					calc(var(--nais-space-64) * 5 + var(--nais-space-20))
				);
		}
		.inspector-slot {
			border-top: 0;
			border-left: var(--sh-border-width) solid var(--border);
		}
	}
	@container (max-width: 500px) {
		.execution-header {
			align-items: start;
		}
		.logged-duration strong {
			font-size: var(--sh-font-size-xl);
		}
		.diagnostic-summaries {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
