import {
	diagnosticQueryPlanDocument,
	syntheticScreenshotQueryPlanDocument,
	queryPlanLog
} from '../../../../tests/fixtures/queryPlan.js';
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
		'Parent Relationship': 'Outer',
		...values
	};
}

test('the original synthetic example retains distinct measured work and raw cardinality despite deduplicating row observations', () => {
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
	expect(result.findings.filter((f) => f.kind === 'time').map((f) => f.nodeId)).toEqual(
		expect.arrayContaining(['0.1.0', '0.1.0.0'])
	);
	expect(result.findings.filter((f) => f.kind === 'rows')).toHaveLength(2);
	expect(result.nodes.find((node) => node.step.operation === 'Result')?.rowDifference?.label).toBe(
		'200× over'
	);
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
	expect(result.findings).toContainEqual(expect.objectContaining({ nodeId: '0', kind: 'time' }));
	const cheap = analyze(scan({ 'Actual Loops': 10000, 'Actual Total Time': 0.001 }));
	expect(cheap.findings.some((f) => f.kind === 'repeated')).toBe(false);
});

test.each([
	['Actual Total Time', 'time'],
	['Shared Read Blocks', 'reads'],
	['Temp Written Blocks', 'temp']
] as const)('retains a much larger parent observation for inclusive %s', (field, kind) => {
	const result = analyze(
		scan({
			'Node Type': 'Aggregate',
			Strategy: 'Plain',
			[field]: 10000,
			Plans: [scan({ [field]: 1100 })]
		})
	);
	expect(result.findings.filter((f) => f.kind === kind).map((f) => f.nodeId)).toEqual(['0', '0.0']);
});

test('deduplicates nearly identical serial timing, but does not compound coverage through suppressed intermediate nodes', () => {
	const equivalent = analyze(
		scan({
			'Node Type': 'Sort',
			'Actual Total Time': 10000,
			Plans: [scan({ 'Actual Total Time': 9900 })]
		})
	);
	expect(equivalent.findings.filter((f) => f.kind === 'time').map((f) => f.nodeId)).toEqual([
		'0.0'
	]);
	const chain = analyze(
		scan({
			'Actual Total Time': 10000,
			Plans: [
				scan({
					'Actual Total Time': 8100,
					Plans: [scan({ 'Actual Total Time': 6600 })]
				})
			]
		})
	);
	expect(chain.findings.filter((f) => f.kind === 'time').map((f) => f.nodeId)).toEqual([
		'0',
		'0.0.0'
	]);
});

test.each([
	[8000, 1],
	[7999, 2],
	[10001, 2]
])('keeps timing coverage bounded for a child total of %s ms', (childMs, count) => {
	const result = analyze(
		scan({ 'Actual Total Time': 10000, Plans: [scan({ 'Actual Total Time': childMs })] })
	);
	expect(result.findings.filter((f) => f.kind === 'time')).toHaveLength(count);
});

test.each(['Shared Read Blocks', 'Temp Written Blocks'] as const)(
	'only folds identical %s counters and retains the original measurements',
	(field) => {
		const equal = analyze(scan({ [field]: 2000, Plans: [scan({ [field]: 2000 })] }));
		const kind = field === 'Shared Read Blocks' ? 'reads' : 'temp';
		expect(equal.findings.filter((f) => f.kind === kind).map((f) => f.nodeId)).toEqual(['0.0']);
		expect(equal.nodes.map((node) => node.step.values[field])).toEqual([2000, 2000]);
		const different = analyze(scan({ [field]: 2000, Plans: [scan({ [field]: 1999 })] }));
		expect(different.findings.filter((f) => f.kind === kind)).toHaveLength(2);
	}
);

test.each([
	{ 'Parent Relationship': 'InitPlan' },
	{ 'Parent Relationship': 'SubPlan' },
	{ 'CTE Name': 'recent', 'Node Type': 'CTE Scan' },
	{ 'Parent Relationship': 'Future relationship' },
	{ 'Parent Relationship': undefined },
	{ 'Actual Loops': 2, 'Actual Total Time': 4950 },
	{ 'Actual Loops': undefined },
	{ 'Parallel Aware': true },
	{ 'Workers Launched': 2 },
	{ 'Async Capable': true }
])('does not equate inclusive counters across uncertain execution scopes: %j', (scope) => {
	const result = analyze(
		scan({
			'Actual Total Time': 10000,
			'Shared Read Blocks': 2000,
			'Temp Written Blocks': 1000,
			Plans: [
				scan({
					'Actual Total Time': 9900,
					'Shared Read Blocks': 2000,
					'Temp Written Blocks': 1000,
					...scope
				})
			]
		})
	);
	for (const kind of ['reads', 'temp']) {
		expect(result.findings.filter((f) => f.kind === kind)).toHaveLength(2);
	}
	if (scope['Actual Loops'] !== undefined || !('Actual Loops' in scope)) {
		expect(result.findings.filter((f) => f.kind === 'time')).toHaveLength(2);
	}
});

test('does not sum sibling timings or block counters to suppress their parent', () => {
	const result = analyze(
		scan({
			'Node Type': 'Append',
			'Actual Total Time': 12000,
			'Shared Read Blocks': 12000,
			Plans: [
				scan({ 'Actual Total Time': 6000, 'Shared Read Blocks': 6000 }),
				scan({ 'Actual Total Time': 5000, 'Shared Read Blocks': 5000 })
			]
		})
	);
	expect(result.findings.filter((f) => f.kind === 'time').map((f) => f.nodeId)).toEqual([
		'0',
		'0.0',
		'0.1'
	]);
	expect(result.findings.filter((f) => f.kind === 'reads')).toHaveLength(3);
	expect(result.primaryFindings.map((f) => f.nodeId)).toEqual(['0', '0.0', '0.1']);
});

test('preserves independent spills, batches, filters and repeated work rather than treating them as inclusive counters', () => {
	const spills = analyze(
		scan({
			'Node Type': 'Sort',
			'Sort Space Type': 'Disk',
			'Sort Space Used': 2048,
			Plans: [scan({ 'Node Type': 'Sort', 'Sort Space Type': 'Disk', 'Sort Space Used': 1024 })]
		})
	);
	expect(spills.findings.filter((f) => f.kind === 'spill')).toHaveLength(2);
	const batches = analyze(
		scan({
			'Node Type': 'Hash',
			'Hash Batches': 4,
			Plans: [
				{ 'Node Type': 'Hash Join', Plans: [scan({ 'Node Type': 'Hash', 'Hash Batches': 4 })] }
			]
		})
	);
	expect(batches.findings.filter((f) => f.kind === 'batches')).toHaveLength(2);
	const filtered = analyze(
		scan({
			'Node Type': 'Nested Loop',
			'Rows Removed by Filter': 20000,
			Plans: [scan({ 'Rows Removed by Filter': 20000 })]
		})
	);
	expect(filtered.findings.filter((f) => f.kind === 'filter')).toHaveLength(2);
	const repeated = analyze(
		scan({
			'Node Type': 'Nested Loop',
			'Actual Loops': 100,
			'Actual Total Time': 2,
			Plans: [scan({ 'Actual Loops': 100, 'Actual Total Time': 2 })]
		})
	);
	expect(repeated.findings.filter((f) => f.kind === 'repeated')).toHaveLength(2);
});

test('retains all kinds of evidence for a node but chooses only one primary observation per node', () => {
	const result = analyze(
		scan({
			'Actual Total Time': 1500,
			'Actual Rows': 100,
			'Plan Rows': 20000,
			'Shared Read Blocks': 2000,
			'Temp Written Blocks': 874
		})
	);
	expect(result.findings.map((f) => f.kind)).toEqual(['time', 'rows', 'reads', 'temp']);
	expect(result.primaryFindings.map((f) => f.kind)).toEqual(['time']);
	const many = analyze({
		'Node Type': 'Append',
		Plans: Array.from({ length: 4 }, () =>
			scan({
				'Actual Total Time': 1500,
				'Plan Rows': 20000,
				'Shared Read Blocks': 2000
			})
		)
	});
	expect(many.findings).toHaveLength(12);
	expect(many.primaryFindings).toHaveLength(3);
});

test('gives significant serial timing precedence over a small spill, while not ranking parallel accumulation as elapsed time', () => {
	const result = analyze({
		'Node Type': 'Append',
		Plans: [
			scan({
				'Node Type': 'Sort',
				'Sort Space Type': 'Disk',
				'Sort Space Used': 8,
				'Actual Total Time': 1
			}),
			scan({ 'Node Type': 'Gather', 'Actual Total Time': 10000, 'Actual Loops': 4 }),
			scan({ 'Node Type': 'Result', 'Actual Total Time': 1102.15 }),
			scan({ 'Plan Rows': 20000 })
		]
	});
	expect(result.primaryFindings[0]).toMatchObject({ nodeId: '0.2', kind: 'time' });
	expect(result.findings).toContainEqual(expect.objectContaining({ nodeId: '0.1', kind: 'time' }));
	expect(result.nodes[2].accumulatedMs).toBe(40000);
});

test.each(['BitmapAnd', 'BitmapOr'])(
	'does not diagnose %s placeholder zero-row instrumentation as a cardinality error',
	(operation) => {
		const result = analyze(scan({ 'Node Type': operation, 'Actual Rows': 0, 'Plan Rows': 20000 }));
		expect(result.findings.some((f) => f.kind === 'rows')).toBe(false);
		expect(result.nodes[0].cardinalityCaveat).toBe('bitmap');
		expect(result.nodes[0].step.values['Actual Rows']).toBe(0);
	}
);

test.each([
	{ 'Join Type': 'Semi' },
	{ 'Join Type': 'Anti' },
	{ 'Join Type': 'Inner', 'Inner Unique': true }
])('only treats the inner nested-loop input as potentially truncated: %j', (join) => {
	const result = analyze({
		'Node Type': 'Nested Loop',
		...join,
		Plans: [
			scan({ 'Parent Relationship': 'Outer', 'Plan Rows': 20000 }),
			scan({ 'Parent Relationship': 'Inner', 'Plan Rows': 20000 })
		]
	});
	expect(result.nodes[1].rowDifference?.label).toBe('200× over');
	expect(result.nodes[1].earlyStop).toBe(false);
	expect(result.nodes[2].rowDifference).toBeUndefined();
	expect(result.nodes[2].earlyStop).toBe(true);
});

test('does not diagnose a hash-join outer input stopped after one tuple by an empty build side', () => {
	const result = analyze({
		'Node Type': 'Hash Join',
		'Join Type': 'Inner',
		Plans: [
			scan({ 'Actual Rows': 1, 'Plan Rows': 20000 }),
			{
				'Node Type': 'Hash',
				'Parent Relationship': 'Inner',
				'Actual Rows': 0,
				'Plan Rows': 20000,
				'Actual Loops': 1,
				Plans: [scan({ 'Actual Rows': 0, 'Plan Rows': 20000 })]
			}
		]
	});
	const outer = result.nodes[1];
	expect(outer.earlyStop).toBe(true);
	expect(outer.rowDifference).toBeUndefined();
	expect(result.findings.some((finding) => finding.nodeId === outer.id)).toBe(false);
	expect(result.primaryFindings.some((finding) => finding.nodeId === outer.id)).toBe(false);
	expect(outer.step.values).toMatchObject({ 'Actual Rows': 1, 'Plan Rows': 20000 });
	expect(result.nodes[2].earlyStop).toBe(false);
	expect(result.nodes[3].earlyStop).toBe(false);
	expect(result.nodes[3].rowDifference?.label).toBe('No rows returned');
});

test.each(['Left', 'Full', 'Anti'])(
	'preserves outer-input cardinality observations for %s hash joins that must emit unmatched outer rows',
	(join) => {
		const result = analyze({
			'Node Type': 'Hash Join',
			'Join Type': join,
			Plans: [
				scan({ 'Actual Rows': 1, 'Plan Rows': 20000 }),
				{
					'Node Type': 'Hash',
					'Parent Relationship': 'Inner',
					'Actual Rows': 0,
					'Actual Loops': 1
				}
			]
		});
		expect(result.nodes[1].earlyStop).toBe(false);
		expect(result.nodes[1].rowDifference?.label).toBe('20,000× over');
	}
);

test('does not mistake merge-join inner row re-emissions for underestimated cardinality', () => {
	const result = analyze({
		'Node Type': 'Merge Join',
		Plans: [
			scan({ 'Parent Relationship': 'Outer', 'Actual Rows': 20000 }),
			scan({ 'Parent Relationship': 'Inner', 'Actual Rows': 20000 })
		]
	});

	expect(result.nodes[1].rowDifference?.direction).toBe('under');
	expect(result.nodes[2].rowDifference).toBeUndefined();
	expect(result.nodes[2].cardinalityCaveat).toBe('merge-rescan');
	const blocking = analyze({
		'Node Type': 'Merge Join',
		Plans: [
			{ 'Node Type': 'Sort', 'Parent Relationship': 'Inner', Plans: [scan({ 'Plan Rows': 20000 })] }
		]
	});
	expect(blocking.nodes[2].rowDifference?.label).toBe('200× over');
});

test('does not label WindowAgg run-condition output or incrementally consumed input as an estimation error', () => {
	const result = analyze(
		scan({
			'Node Type': 'WindowAgg',
			'Run Condition': '(row_number() <= 1)',
			'Actual Rows': 1,
			'Plan Rows': 20000,
			Plans: [scan({ 'Actual Rows': 1, 'Plan Rows': 20000 })]
		})
	);
	expect(result.findings.some((f) => f.kind === 'rows')).toBe(false);
	const incremental = analyze({
		'Node Type': 'Limit',
		Plans: [scan({ 'Node Type': 'Incremental Sort', Plans: [scan({ 'Plan Rows': 20000 })] })]
	});
	expect(incremental.findings.some((f) => f.kind === 'rows')).toBe(false);
});

test('does not deduplicate coincidentally equal cardinalities across a join', () => {
	const result = analyze(
		scan({
			'Node Type': 'Nested Loop',
			'Plan Rows': 20000,
			Plans: [scan({ 'Plan Rows': 20000 }), scan({ 'Actual Rows': 1, 'Plan Rows': 1 })]
		})
	);
	expect(result.findings.filter((f) => f.kind === 'rows')).toHaveLength(2);
});

test('the explicitly synthetic screenshot fixture has sibling Result/Aggregate work and trustworthy primary observations', () => {
	const result = analyze(syntheticScreenshotQueryPlanDocument.Plan);
	expect(result.nodes).toHaveLength(9);
	const resultNode = result.nodes.find((n) => n.step.operation === 'Result')!;
	const aggregate = result.nodes.find((n) => n.step.operation === 'Aggregate')!;
	expect(resultNode.parentId).toBe(aggregate.parentId);
	expect(result.nodes.find((n) => n.step.operation === 'Function Scan')?.relationship).toBe(
		'InitPlan'
	);
	expect(result.primaryFindings.map((f) => f.kind)).toEqual(['time', 'rows', 'temp']);
	expect(result.primaryFindings[0]).toMatchObject({
		nodeId: resultNode.id,
		title: 'Measured time in Result'
	});
	expect(result.primaryFindings[1].nodeId).toBe(aggregate.id);
	expect(
		result.nodes.find((n) => n.step.operation === 'CTE Scan')?.step.values['Temp Written Blocks']
	).toBe(874);
	expect(result.findings.length).toBeGreaterThan(result.primaryFindings.length);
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
	const semi = analyze({
		'Node Type': 'Nested Loop',
		'Join Type': 'Semi',
		Plans: [{ ...truncated, 'Parent Relationship': 'Inner' }]
	});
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
