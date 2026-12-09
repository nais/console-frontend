import { diagnosticQueryPlanDocument, queryPlanLog } from '../../../../tests/fixtures/queryPlan.js';
import { parseQueryPlan } from './queryPlans.js';
import { analyzeQueryPlan, formatPlanDuration } from './queryPlanAnalysis.js';

function analyze(Plan: Record<string, unknown>) {
	const result = parseQueryPlan(queryPlanLog({ 'Query Text': 'SELECT ...', Plan }));
	if (!result.plan) throw new Error(result.error);
	return analyzeQueryPlan(result.plan);
}

function scan(values: Record<string, unknown> = {}) {
	return {
		'Node Type': 'Seq Scan',
		'Relation Name': 'orders',
		'Actual Rows': 100,
		'Plan Rows': 100,
		'Actual Loops': 1,
		...values
	};
}

test('the acceptance example reveals duration, measured Result work and Aggregate cardinality without repeating ancestors', () => {
	const parsed = parseQueryPlan(queryPlanLog(diagnosticQueryPlanDocument));
	if (!parsed.plan) throw new Error(parsed.error);
	parsed.plan.durationMs = 1240.429;
	const result = analyzeQueryPlan(parsed.plan);
	expect(formatPlanDuration(parsed.plan.durationMs)).toBe('1.24 s');
	expect(result.nodes).toHaveLength(9);
	expect(result.nodes[0].step.values['Actual Rows']).toBe(15);
	expect(result.findings).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				title: 'Measured time in Result',
				description: expect.stringContaining('1,102.15 ms')
			}),
			expect.objectContaining({ title: 'Aggregate: 200× over' })
		])
	);
	expect(result.findings.filter((f) => f.kind === 'time')).toHaveLength(1);
	expect(result.findings.filter((f) => f.kind === 'rows')).toHaveLength(1);
	expect(
		result.nodes.find((node) => node.step.operation === 'Result')?.rowDifference
	).toBeUndefined();
	expect(
		result.nodes.find((n) => n.step.operation === 'CTE Scan')?.step.values['Actual Rows']
	).toBe(200000);
});

test('loop averages produce accumulated measurements without treating them as wall-clock time', () => {
	const result = analyze({
		'Node Type': 'Nested Loop',
		'Actual Total Time': 800,
		'Actual Loops': 1,
		Plans: [
			scan(),
			scan({
				'Node Type': 'Index Scan',
				'Actual Rows': 0.5,
				'Plan Rows': 1,
				'Actual Total Time': 2,
				'Actual Loops': 200
			})
		]
	});
	const inner = result.nodes[2];
	expect(inner.accumulatedMs).toBe(400);
	expect(inner.emittedRows).toBe(100);
	expect(inner.rowDifference).toBeUndefined();
	expect(result.findings).toContainEqual(
		expect.objectContaining({ kind: 'repeated', nodeId: inner.id })
	);
	expect(result.findings.some((f) => f.nodeId === '0' && f.kind === 'time')).toBe(false);
	const cheap = analyze(scan({ 'Actual Loops': 10000, 'Actual Total Time': 0.001 }));
	expect(cheap.findings.some((f) => f.kind === 'repeated')).toBe(false);
});

test.each([
	{ actual: 100, estimated: 20000, label: '200× over' },
	{ actual: 20000, estimated: 100, label: '200× under' },
	{ actual: 0, estimated: 20000, label: 'No rows returned' },
	{ actual: 20000, estimated: 0, label: 'Zero-row estimate' },
	{ actual: 0.5, estimated: 20000, label: '40,000× over' },
	{ actual: 1, estimated: 10, label: undefined },
	{ actual: 100, estimated: 1100, label: '11× over' }
])(
	'uses equivalent per-loop cardinalities with safe thresholds: %j',
	({ actual, estimated, label }) => {
		expect(
			analyze(scan({ 'Actual Rows': actual, 'Plan Rows': estimated, 'Actual Loops': 4 })).nodes[0]
				.rowDifference?.label
		).toBe(label);
	}
);

test('suppresses overestimate claims under early stops but permits evidence below a blocking Sort', () => {
	const truncated = scan({ 'Actual Rows': 15, 'Plan Rows': 20000 });
	expect(analyze({ 'Node Type': 'Limit', Plans: [truncated] }).findings).toEqual([]);
	const blocking = analyze({
		'Node Type': 'Limit',
		Plans: [{ 'Node Type': 'Sort', Plans: [truncated] }]
	});
	expect(blocking.findings).toContainEqual(
		expect.objectContaining({ kind: 'rows', nodeId: '0.0.0' })
	);
	const semi = analyze({ 'Node Type': 'Nested Loop', 'Join Type': 'Semi', Plans: [truncated] });
	expect(semi.findings).toEqual([]);
});

test('never-executed nodes and incomplete timing cannot produce timing or cardinality findings', () => {
	const never = analyze(
		scan({ 'Actual Loops': 0, 'Actual Rows': 0, 'Plan Rows': 20000, 'Actual Total Time': 400 })
	);
	expect(never.findings).toEqual([]);
	expect(never.nodes[0].accumulatedMs).toBeUndefined();
	const missingLoops = analyze(scan({ 'Actual Loops': undefined, 'Actual Total Time': 400 }));
	expect(missingLoops.nodes[0].accumulatedMs).toBeUndefined();
	expect(missingLoops.findings).toEqual([]);
});

test('preserves CTE, InitPlan and SubPlan identities without inventing time subtraction', () => {
	const result = analyze({
		'Node Type': 'Result',
		'Actual Total Time': 100,
		'Actual Loops': 1,
		Plans: [
			scan({
				'Parent Relationship': 'InitPlan',
				'Subplan Name': 'CTE recent',
				'Actual Total Time': 100,
				'Actual Loops': 2
			}),
			scan({
				'Node Type': 'CTE Scan',
				'CTE Name': 'recent',
				'Parent Relationship': 'SubPlan',
				'Subplan Name': 'SubPlan 2'
			})
		]
	});
	expect(new Set(result.nodes.map((n) => n.id)).size).toBe(3);
	expect(result.nodes[1].relationship).toBe('InitPlan');
	expect(result.nodes[2].context).toContain('recent');
	expect(result.nodes[1].accumulatedMs).toBe(200);
	expect(result.maxTime).toBe(200);
	expect(result.nodes[0]).not.toHaveProperty('selfMs');
});

test('parallel instrumentation is not summed again and accumulated timing can exceed statement time', () => {
	const result = analyze({
		'Node Type': 'Gather',
		'Actual Total Time': 200,
		'Actual Loops': 1,
		'Workers Launched': 2,
		Plans: [
			scan({
				'Parallel Aware': true,
				'Actual Total Time': 150,
				'Actual Loops': 3,
				Workers: [
					{ 'Worker Number': 0, 'Actual Total Time': 160 },
					{ 'Worker Number': 1, 'Actual Total Time': 140 }
				]
			})
		]
	});
	expect(result.nodes[1].parallel).toBe(true);
	expect(result.nodes[1].accumulatedMs).toBe(450);
	expect(result.maxTime).toBe(450);
	expect(result.findings.find((f) => f.kind === 'time')?.description).toContain(
		'Parallel work can overlap'
	);
});

test('uses measured spill, hash and filter evidence without condemning operation types or inventing disk latency', () => {
	const sort = analyze({
		'Node Type': 'Sort',
		'Actual Loops': 1,
		'Sort Space Type': 'Disk',
		'Sort Method': 'external merge',
		'Sort Space Used': 2048
	});
	expect(sort.findings[0]).toMatchObject({
		kind: 'spill',
		description: expect.stringContaining('2,048 kB')
	});
	const hash = analyze({
		'Node Type': 'Hash',
		'Actual Loops': 1,
		'Hash Batches': 4,
		'Temp Written Blocks': 100
	});
	expect(hash.findings.map((f) => f.kind)).toContain('batches');
	const filtered = analyze(scan({ 'Rows Removed by Filter': 20000 }));
	expect(filtered.findings.map((f) => f.kind)).toContain('filter');
	expect(analyze(scan()).findings).toEqual([]);
	const missingSize = analyze({ 'Node Type': 'Sort', 'Sort Space Type': 'Disk' });
	expect(missingSize.findings[0].description).not.toContain('0 kB');
});

test('buffer counters overlap, and missing buffer or time values stay unavailable', () => {
	const result = analyze({
		'Node Type': 'Result',
		'Shared Read Blocks': 2000,
		'Actual Loops': 1,
		Plans: [scan({ 'Shared Read Blocks': 2000 })]
	});
	expect(result.findings.filter((f) => f.kind === 'reads')).toHaveLength(1);
	expect(result.findings[0].description).toContain('not necessarily a physical disk read');
	expect(result.maxTime).toBe(0);
	expect(result.nodes[1].step.values['Shared Hit Blocks']).toBeUndefined();
	const repeated = analyze(scan({ 'Actual Loops': 100, 'Shared Read Blocks': 1000 }));
	expect(repeated.findings[0].description).toContain('1,000 blocks');
});

test('duration formatting does not turn a positive fractional measurement into a displayed zero', () => {
	expect(formatPlanDuration(0.0001)).toBe('<0.01 ms');
	expect(formatPlanDuration(1240.429, true)).toBe('1,240.429 ms');
});

test('planner cost alone cannot create a timing observation or a measured time scale', () => {
	const result = analyze(scan({ 'Startup Cost': 1000000, 'Total Cost': 1000000000 }));
	expect(result.maxTime).toBe(0);
	expect(result.nodes[0].accumulatedMs).toBeUndefined();
	expect(result.findings).toEqual([]);
});

test('unknown operations, large numbers and deep plans remain inspectable without invalid derived values', () => {
	let step: Record<string, unknown> = scan({
		'Node Type': 'Future Scan',
		'Actual Total Time': 1e308,
		'Actual Loops': 1e308,
		Future: { value: 'retained' }
	});
	for (let i = 0; i < 50; i++) step = { 'Node Type': 'Result', Plans: [step] };
	const result = analyze(step);
	expect(result.nodes).toHaveLength(51);
	expect(result.nodes.at(-1)?.step.raw.Future).toEqual({ value: 'retained' });
	expect(result.nodes.at(-1)?.accumulatedMs).toBeUndefined();
	expect(result.maxTime).toBe(0);
});
