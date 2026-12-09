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
	cardinalityCaveat?: 'bitmap' | 'merge-rescan';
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
};

function cardinality(
	step: QueryPlanStep,
	earlyStop: boolean,
	caveat: AnalyzedPlanStep['cardinalityCaveat']
): RowDifference | undefined {
	if (caveat) return;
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

function serialTiming(node: AnalyzedPlanStep) {
	return !node.parallel && node.step.raw['Async Capable'] !== true;
}

function separateScope(node: AnalyzedPlanStep) {
	return (
		!serialTiming(node) ||
		node.step.raw['Subplan Name'] !== undefined ||
		node.step.raw['CTE Name'] !== undefined ||
		['CTE Scan', 'WorkTable Scan', 'Recursive Union'].includes(node.step.operation) ||
		(node.relationship !== undefined && !['Outer', 'Inner', 'Member'].includes(node.relationship))
	);
}

function comparableInput(parent: AnalyzedPlanStep, child: AnalyzedPlanStep) {
	const loops = metric(parent.step, 'Actual Loops');
	return (
		!separateScope(parent) &&
		!separateScope(child) &&
		['Outer', 'Inner', 'Member'].includes(child.relationship ?? '') &&
		loops !== undefined &&
		loops > 0 &&
		loops === metric(child.step, 'Actual Loops')
	);
}

function sameCardinality(parent: AnalyzedPlanStep, child: AnalyzedPlanStep) {
	return (
		parent.step.children.length === 1 &&
		[
			'Result',
			'Sort',
			'Incremental Sort',
			'WindowAgg',
			'Materialize',
			'Memoize',
			'Subquery Scan'
		].includes(parent.step.operation) &&
		parent.step.raw.Filter === undefined &&
		parent.step.raw['Run Condition'] === undefined &&
		parent.rowDifference?.direction === child.rowDifference?.direction &&
		metric(parent.step, 'Actual Rows') === metric(child.step, 'Actual Rows') &&
		metric(parent.step, 'Plan Rows') === metric(child.step, 'Plan Rows')
	);
}

function deduplicate(findings: PlanFinding[], byId: Map<string, AnalyzedPlanStep>) {
	const suppressed = new Set<string>();
	const candidates = new Set(findings.map((finding) => finding.id));
	for (const source of [...findings].reverse()) {
		if (suppressed.has(source.id) || !['time', 'rows', 'reads', 'temp'].includes(source.kind))
			continue;
		const node = byId.get(source.nodeId)!;
		let child = node;
		let parent = child.parentId ? byId.get(child.parentId) : undefined;
		while (parent && comparableInput(parent, child)) {
			if (source.kind === 'rows' && !sameCardinality(parent, child)) break;
			const id = `${parent.id}-${source.kind}`;
			if (candidates.has(id)) {
				let redundant = source.kind === 'rows';
				if (source.kind === 'time') {
					redundant =
						node.accumulatedMs! >= parent.accumulatedMs! * 0.8 &&
						node.accumulatedMs! <= parent.accumulatedMs!;
				} else if (source.kind === 'reads' || source.kind === 'temp') {
					const field = source.kind === 'reads' ? 'Shared Read Blocks' : 'Temp Written Blocks';
					redundant = metric(node.step, field) === metric(parent.step, field);
				}
				if (redundant) suppressed.add(id);
			}
			child = parent;
			parent = child.parentId ? byId.get(child.parentId) : undefined;
		}
	}
	return findings.filter((finding) => !suppressed.has(finding.id));
}

export function analyzeQueryPlan(plan: QueryPlan) {
	const nodes: AnalyzedPlanStep[] = [];
	const byId = new Map<string, AnalyzedPlanStep>();
	function visit(
		step: QueryPlanStep,
		parent: AnalyzedPlanStep | undefined,
		earlyStop: boolean,
		parallel: boolean,
		mergeRescan: boolean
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
			earlyStop:
				earlyStop || (step.operation === 'WindowAgg' && step.raw['Run Condition'] !== undefined),
			cardinalityCaveat: ['BitmapAnd', 'BitmapOr'].includes(step.operation)
				? 'bitmap'
				: mergeRescan
					? 'merge-rescan'
					: undefined,
			parallel:
				parallel ||
				step.raw['Parallel Aware'] === true ||
				step.operation.startsWith('Gather') ||
				(Array.isArray(step.raw.Workers) && step.raw.Workers.length > 0) ||
				(metric(step, 'Workers Launched') ?? 0) > 0 ||
				(metric(step, 'Workers Launched') === undefined &&
					(metric(step, 'Workers Planned') ?? 0) > 0),
			accumulatedMs:
				metric(step, 'Actual Loops') === 0
					? undefined
					: product(metric(step, 'Actual Total Time'), metric(step, 'Actual Loops')),
			emittedRows: product(metric(step, 'Actual Rows'), metric(step, 'Actual Loops'))
		};
		node.rowDifference = cardinality(step, node.earlyStop, node.cardinalityCaveat);
		nodes.push(node);
		byId.set(node.id, node);
		for (const child of step.children) {
			const relationship = child.raw['Parent Relationship'];
			const special =
				['InitPlan', 'SubPlan'].includes(String(relationship)) ||
				child.raw['Subplan Name'] !== undefined ||
				child.raw['CTE Name'] !== undefined;
			const innerMayStop =
				step.operation === 'Nested Loop' &&
				(['Semi', 'Anti'].includes(String(step.raw['Join Type'])) ||
					step.raw['Inner Unique'] === true) &&
				relationship !== 'Outer';
			const outerMayStop =
				step.operation === 'Hash Join' &&
				!['Left', 'Full', 'Anti'].includes(String(step.raw['Join Type'])) &&
				relationship === 'Outer';
			const mayStop =
				special ||
				step.operation === 'Limit' ||
				step.operation === 'Merge Join' ||
				innerMayStop ||
				outerMayStop ||
				(step.operation === 'WindowAgg' && step.raw['Run Condition'] !== undefined) ||
				(earlyStop && !fullyConsumesInput(step));
			visit(
				child,
				node,
				mayStop,
				node.parallel,
				!special &&
					((mergeRescan && !fullyConsumesInput(step)) ||
						(step.operation === 'Merge Join' && relationship !== 'Outer'))
			);
		}
	}
	visit(plan.step, undefined, false, false, false);
	const maxTime = nodes.reduce((max, node) => Math.max(max, node.accumulatedMs ?? 0), 0);
	const candidates: PlanFinding[] = [];
	function add(
		node: AnalyzedPlanStep,
		kind: PlanFinding['kind'],
		title: string,
		description: string,
		anomaly = false
	) {
		candidates.push({
			id: `${node.id}-${kind}`,
			nodeId: node.id,
			kind,
			title,
			description,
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
				true
			);
		if (node.accumulatedMs !== undefined && node.accumulatedMs >= 100) {
			add(
				node,
				'time',
				`Measured time in ${step.operation}`,
				`${formatPlanDuration(node.accumulatedMs, true)} accumulated inclusive time (${formatPlanNumber(metric(step, 'Actual Total Time')!)} ms per loop × ${formatPlanNumber(metric(step, 'Actual Loops')!)} loops). Includes input operations; this is not self time or a share of statement duration.${node.parallel ? ' Parallel work can overlap.' : ''}`
			);
		}
		const loops = metric(step, 'Actual Loops');
		if (loops !== undefined && loops >= 100 && (node.accumulatedMs ?? 0) >= 100 && !node.parallel) {
			add(
				node,
				'repeated',
				`Repeated work in ${step.operation}`,
				`${formatPlanNumber(loops)} loops × ${formatPlanNumber(metric(step, 'Actual Total Time')!)} ms per loop = ${formatPlanDuration(node.accumulatedMs!, true)} accumulated inclusive time. Repetition can be intentional; inspect the surrounding join.`
			);
		}
		if (step.raw['Sort Space Type'] === 'Disk' || (metric(step, 'Disk Usage') ?? 0) > 0) {
			const space = metric(step, 'Sort Space Used') ?? metric(step, 'Disk Usage');
			add(
				node,
				'spill',
				`${step.operation} used disk space`,
				`${step.operation} recorded disk-backed work${space === undefined ? '' : ` using ${formatPlanNumber(space)} kB`}${typeof step.raw['Sort Method'] === 'string' ? ` (${step.raw['Sort Method']})` : ''}. This is evidence of disk-backed work, not a measured disk delay.`,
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
				`${formatPlanNumber(removed)} rows removed by the filter across all loops, compared with ${formatPlanNumber(node.emittedRows)} rows emitted. Rows emitted are not the total number scanned.`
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
					`${formatPlanNumber(value)} blocks recorded, including descendant operations. ${kind === 'reads' ? 'A shared block read is not necessarily a physical disk read.' : 'Temporary block activity does not by itself establish I/O latency.'}`
				);
		}
	}
	const serialTime = nodes.reduce(
		(max, node) => (serialTiming(node) ? Math.max(max, node.accumulatedMs ?? 0) : max),
		0
	);
	const significantTime = (finding: PlanFinding) => {
		const node = byId.get(finding.nodeId)!;
		return (
			['time', 'repeated'].includes(finding.kind) &&
			serialTiming(node) &&
			(node.accumulatedMs ?? 0) >= Math.max(100, serialTime * 0.25)
		);
	};
	const order: PlanFinding['kind'][] = [
		'rows',
		'spill',
		'batches',
		'filter',
		'reads',
		'temp',
		'repeated',
		'time'
	];
	function magnitude(finding: PlanFinding) {
		const node = byId.get(finding.nodeId)!;
		const values = node.step.values;
		switch (finding.kind) {
			case 'rows':
				return Math.abs(values['Actual Rows']! - values['Plan Rows']!);
			case 'spill':
				return values['Sort Space Used'] ?? values['Disk Usage'] ?? 0;
			case 'batches':
				return values['Hash Batches']!;
			case 'filter':
				return product(values['Rows Removed by Filter'], values['Actual Loops'])!;
			case 'reads':
				return values['Shared Read Blocks']!;
			case 'temp':
				return values['Temp Written Blocks']!;
			case 'time':
			case 'repeated':
				return serialTiming(node) ? node.accumulatedMs! : 0;
		}
	}
	const findings = deduplicate(candidates, byId).sort((a, b) => {
		const first = significantTime(a),
			second = significantTime(b);
		if (first !== second) return first ? -1 : 1;
		if (first && second) {
			const time = byId.get(b.nodeId)!.accumulatedMs! - byId.get(a.nodeId)!.accumulatedMs!;
			if (time) return time;
		}
		return (
			order.indexOf(a.kind) - order.indexOf(b.kind) ||
			magnitude(b) - magnitude(a) ||
			(a.kind === 'rows' ? byId.get(b.nodeId)!.depth - byId.get(a.nodeId)!.depth : 0)
		);
	});
	const primaryFindings: PlanFinding[] = [];
	const selectedNodes = new Set<string>();
	const selectedKinds = new Set<PlanFinding['kind']>();
	for (const diverse of [true, false]) {
		for (const finding of findings) {
			if (primaryFindings.length === 3) break;
			if (
				selectedNodes.has(finding.nodeId) ||
				(diverse && selectedKinds.has(finding.kind) && !significantTime(finding))
			)
				continue;
			primaryFindings.push(finding);
			selectedNodes.add(finding.nodeId);
			selectedKinds.add(finding.kind);
		}
	}
	return { nodes, byId, findings, primaryFindings, maxTime };
}

export type QueryPlanAnalysis = ReturnType<typeof analyzeQueryPlan>;
