import { queryPlanMetric as metric, type QueryPlan, type QueryPlanStep } from './queryPlans.js';

export function formatPlanNumber(value: number) {
	if (value > 0 && value < 0.001) return '<0.001';
	return value.toLocaleString('en-GB', { maximumFractionDigits: 3 });
}

export function formatPlanDuration(ms: number, precise = false) {
	if (precise) return `${formatPlanNumber(ms)} ms`;
	if (ms > 0 && ms < 0.01) return '<0.01 ms';
	if (ms < 1000) return `${ms.toLocaleString('en-GB', { maximumFractionDigits: 2 })} ms`;
	if (ms < 60_000) return `${(ms / 1000).toLocaleString('en-GB', { maximumFractionDigits: 2 })} s`;
	return `${(ms / 60_000).toLocaleString('en-GB', { maximumFractionDigits: 2 })} min`;
}

function product(a: number | undefined, b: number | undefined) {
	if (a === undefined || b === undefined) return undefined;
	const value = a * b;
	return Number.isFinite(value) ? value : undefined;
}

export type RowDifference = {
	label: string;
	description: string;
	direction: 'over' | 'under';
};

export type AnalyzedPlanStep = {
	id: string;
	step: QueryPlanStep;
	parentId?: string;
	depth: number;
	title: string;
	context: string;
	relationship?: string;
	earlyStop: boolean;
	parallel: boolean;
	accumulatedMs?: number;
	emittedRows?: number;
	rowDifference?: RowDifference;
};

export type PlanFinding = {
	id: string;
	nodeId: string;
	kind: 'time' | 'rows' | 'repeated' | 'spill' | 'batches' | 'filter' | 'reads' | 'temp';
	title: string;
	description: string;
	anomaly: boolean;
	priority: number;
};

function cardinality(step: QueryPlanStep, earlyStop: boolean): RowDifference | undefined {
	const actual = metric(step, 'Actual Rows');
	const estimated = metric(step, 'Plan Rows');
	const loops = metric(step, 'Actual Loops');
	if (actual === undefined || estimated === undefined || loops === undefined || loops === 0) return;
	if (Math.abs(actual - estimated) < 1000) return;
	const direction = estimated > actual ? 'over' : 'under';
	if (direction === 'over' && earlyStop) return;
	const smaller = Math.min(actual, estimated);
	const ratio = Math.max(actual, estimated) / smaller;
	if (smaller > 0 && (!Number.isFinite(ratio) || ratio < 10)) return;
	const label =
		smaller === 0
			? actual === 0
				? 'No rows returned'
				: 'Zero-row estimate'
			: `${formatPlanNumber(ratio)}× ${direction}`;
	return {
		label,
		direction,
		description: `${step.operation} returned ${formatPlanNumber(actual)} rows per loop; PostgreSQL estimated ${formatPlanNumber(estimated)}. This is an observed difference, not proof of stale statistics.`
	};
}

function fullyConsumesInput(step: QueryPlanStep) {
	return (
		step.operation === 'Sort' ||
		step.operation === 'Hash' ||
		(step.operation === 'Aggregate' && ['Plain', 'Hashed'].includes(String(step.raw.Strategy)))
	);
}

export function analyzeQueryPlan(plan: QueryPlan) {
	const nodes: AnalyzedPlanStep[] = [];
	const byId = new Map<string, AnalyzedPlanStep>();
	function visit(
		step: QueryPlanStep,
		parent: AnalyzedPlanStep | undefined,
		earlyStop: boolean,
		parallel: boolean
	) {
		const relationship =
			typeof step.raw['Parent Relationship'] === 'string'
				? step.raw['Parent Relationship']
				: undefined;
		const context = step.details
			.filter((detail) =>
				[
					'Table',
					'Index',
					'CTE',
					'Subplan',
					'Join type',
					'Strategy',
					'Function',
					'Partial mode'
				].includes(detail.label)
			)
			.map((detail) => detail.value)
			.join(' · ');
		const node: AnalyzedPlanStep = {
			id: step.id,
			step,
			parentId: parent?.id,
			depth: parent ? parent.depth + 1 : 0,
			title: [
				step.operation,
				...step.details
					.filter((detail) => ['Table', 'Index', 'CTE', 'Subplan'].includes(detail.label))
					.map((detail) => detail.value)
			].join(' '),
			context,
			relationship,
			earlyStop,
			parallel:
				parallel ||
				step.raw['Parallel Aware'] === true ||
				step.operation.startsWith('Gather') ||
				Array.isArray(step.raw.Workers),
			accumulatedMs:
				metric(step, 'Actual Loops') === 0
					? undefined
					: product(metric(step, 'Actual Total Time'), metric(step, 'Actual Loops')),
			emittedRows: product(metric(step, 'Actual Rows'), metric(step, 'Actual Loops')),
			rowDifference: cardinality(step, earlyStop)
		};
		nodes.push(node);
		byId.set(node.id, node);
		for (const child of step.children) {
			const special = ['InitPlan', 'SubPlan'].includes(String(child.raw['Parent Relationship']));
			const mayStop =
				special ||
				step.operation === 'Limit' ||
				step.operation === 'Merge Join' ||
				['Semi', 'Anti'].includes(String(step.raw['Join Type'])) ||
				step.raw['Inner Unique'] === true ||
				(earlyStop && !fullyConsumesInput(step));
			visit(child, node, mayStop, node.parallel);
		}
	}
	visit(plan.step, undefined, false, false);
	const maxTime = nodes.reduce((max, node) => Math.max(max, node.accumulatedMs ?? 0), 0);
	const candidates: PlanFinding[] = [];
	function add(
		node: AnalyzedPlanStep,
		kind: PlanFinding['kind'],
		title: string,
		description: string,
		priority: number,
		anomaly = false
	) {
		candidates.push({
			id: `${node.id}-${kind}`,
			nodeId: node.id,
			kind,
			title,
			description,
			priority,
			anomaly
		});
	}
	for (const node of nodes) {
		const { step } = node;
		if (metric(step, 'Actual Loops') === 0) continue;
		if (node.rowDifference)
			add(
				node,
				'rows',
				`${step.operation}: ${node.rowDifference.label}`,
				node.rowDifference.description,
				90,
				true
			);
		if (node.accumulatedMs !== undefined && node.accumulatedMs >= Math.max(100, maxTime * 0.1)) {
			add(
				node,
				'time',
				`Measured time in ${step.operation}`,
				`${formatPlanDuration(node.accumulatedMs, true)} accumulated inclusive time (${formatPlanNumber(metric(step, 'Actual Total Time')!)} ms per loop × ${formatPlanNumber(metric(step, 'Actual Loops')!)} loops). Includes input operations; this is not self time or a share of statement duration.${node.parallel ? ' Parallel work can overlap.' : ''}`,
				80
			);
		}
		const loops = metric(step, 'Actual Loops');
		if (loops !== undefined && loops >= 100 && (node.accumulatedMs ?? 0) >= 100 && !node.parallel) {
			add(
				node,
				'repeated',
				`Repeated work in ${step.operation}`,
				`${formatPlanNumber(loops)} loops × ${formatPlanNumber(metric(step, 'Actual Total Time')!)} ms per loop = ${formatPlanDuration(node.accumulatedMs!, true)} accumulated inclusive time. Repetition can be intentional; inspect the surrounding join.`,
				85
			);
		}
		if (step.raw['Sort Space Type'] === 'Disk' || (metric(step, 'Disk Usage') ?? 0) > 0) {
			const space = metric(step, 'Sort Space Used') ?? metric(step, 'Disk Usage');
			add(
				node,
				'spill',
				`${step.operation} used disk space`,
				`${step.operation} recorded disk-backed work${space === undefined ? '' : ` using ${formatPlanNumber(space)} kB`}${typeof step.raw['Sort Method'] === 'string' ? ` (${step.raw['Sort Method']})` : ''}. This is evidence of disk-backed work, not a measured disk delay.`,
				100,
				true
			);
		}
		const batches = metric(step, 'Hash Batches');
		if (batches !== undefined && batches > 1)
			add(
				node,
				'batches',
				'Hash used multiple batches',
				`${formatPlanNumber(batches)} hash batches were recorded. Inspect memory and temporary block activity; batching alone does not measure I/O delay.`,
				95,
				true
			);
		const removed = product(metric(step, 'Rows Removed by Filter'), loops);
		if (
			removed !== undefined &&
			removed >= 10000 &&
			node.emittedRows !== undefined &&
			removed >= node.emittedRows * 10
		) {
			add(
				node,
				'filter',
				`Many rows filtered by ${step.operation}`,
				`${formatPlanNumber(removed)} rows removed by the filter across all loops, compared with ${formatPlanNumber(node.emittedRows)} rows emitted. Rows emitted are not the total number scanned.`,
				70
			);
		}
		for (const [field, kind, title, threshold] of [
			['Shared Read Blocks', 'reads', 'Shared block reads', 1000],
			['Temp Written Blocks', 'temp', 'Temporary blocks written', 1]
		] as const) {
			const value = metric(step, field);
			if (value !== undefined && value >= threshold)
				add(
					node,
					kind,
					`${title} in ${step.operation}`,
					`${formatPlanNumber(value)} blocks recorded, including descendant operations. ${kind === 'reads' ? 'A shared block read is not necessarily a physical disk read.' : 'Temporary block activity does not by itself establish I/O latency.'}`,
					60
				);
		}
	}
	const ancestorsWithFinding = new Set<string>();
	for (const finding of candidates) {
		let parent = byId.get(finding.nodeId)?.parentId;
		while (parent) {
			const ancestor = byId.get(parent)!;
			const source = byId.get(finding.nodeId)!;
			if (
				finding.kind !== 'rows' ||
				(ancestor.rowDifference?.direction === source.rowDifference?.direction &&
					metric(ancestor.step, 'Actual Rows') === metric(source.step, 'Actual Rows') &&
					metric(ancestor.step, 'Plan Rows') === metric(source.step, 'Plan Rows'))
			)
				ancestorsWithFinding.add(`${parent}-${finding.kind}`);
			parent = byId.get(parent)?.parentId;
		}
	}
	for (const node of nodes) {
		if (ancestorsWithFinding.has(`${node.id}-rows`)) node.rowDifference = undefined;
	}
	const findings = candidates
		.filter((finding) => !ancestorsWithFinding.has(finding.id))
		.filter(
			(finding) =>
				finding.kind !== 'time' ||
				!candidates.some((other) => other.nodeId === finding.nodeId && other.kind === 'repeated')
		)
		.sort(
			(a, b) =>
				b.priority - a.priority ||
				(byId.get(b.nodeId)?.accumulatedMs ?? 0) - (byId.get(a.nodeId)?.accumulatedMs ?? 0) ||
				a.nodeId.localeCompare(b.nodeId)
		)
		.slice(0, 5);
	return { nodes, byId, findings, maxTime };
}

export type QueryPlanAnalysis = ReturnType<typeof analyzeQueryPlan>;
