import { queryPlanDocument, queryPlanLog } from '../../../../tests/fixtures/queryPlan.js';
import { parseQueryPlan, queryPlansLogQuery } from './queryPlans.js';

test('reads nested CNPG auto_explain JSON without inventing timings or losing query ID precision', () => {
	const result = parseQueryPlan(queryPlanLog());
	expect(result.error).toBeUndefined();
	expect(result.plan).toMatchObject({
		durationMs: 1500.845,
		sql: queryPlanDocument['Query Text'],
		queryId: '-9223372036854775807',
		database: 'app',
		user: 'app_user',
		step: {
			operation: 'Hash Join',
			children: [
				{ operation: 'Seq Scan', details: [{ label: 'Table', value: 'orders' }] },
				{
					operation: 'Index Scan',
					values: { 'Actual Loops': 6 }
				}
			]
		}
	});
	expect(result.plan?.step.values['Shared Hit Blocks']).toBe(0);
	expect(result.plan?.step.values['Actual Total Time']).toBeUndefined();
	expect(JSON.parse(result.plan!.json)).toEqual(queryPlanDocument);
});

test('reads the single Result step format and optional per-loop timings', () => {
	const result = parseQueryPlan(
		queryPlanLog({
			'Query Text': 'select pg_sleep(1.5);',
			Plan: {
				'Node Type': 'Result',
				'Actual Rows': 1,
				'Actual Loops': 1,
				'Actual Total Time': 1500.845
			}
		})
	);
	expect(result.plan?.step.children).toEqual([]);
	expect(result.plan?.step.values['Actual Total Time']).toBe(1500.845);
});

test.each([
	'{"logger":"postgres","record":',
	JSON.stringify({ logger: 'postgres', record: { message: 'duration: 1000 ms plan:\n{' } }),
	queryPlanLog({ 'Query Text': 'select 1', Plan: { 'Node Type': 'Result', Plans: {} } }),
	JSON.stringify({ logger: 'postgres', record: { message: 'ordinary log' } })
])('reports incomplete or unsupported logs explicitly', (message) => {
	expect(parseQueryPlan(message)).toEqual({ error: expect.any(String) });
});

test('preserves unknown fields and excludes malformed optional instrumentation with an explicit warning', () => {
	const result = parseQueryPlan(
		queryPlanLog({
			'Query Text': 'SELECT 1',
			Plan: {
				'Node Type': 'Future Scan',
				'Actual Rows': -1,
				'Actual Total Time': 'invalid',
				Filter: {},
				Future: { count: 42 }
			}
		})
	);
	expect(result.plan?.warnings).toHaveLength(1);
	expect(result.plan?.step.values['Actual Rows']).toBeUndefined();
	expect(result.plan?.step.raw.Future).toEqual({ count: 42 });
	expect(result.plan?.json).toContain('"Actual Rows": -1');
});

test('malformed optional execution metadata does not hide a valid plan or coerce a numeric query ID', () => {
	const log = JSON.parse(queryPlanLog());
	log.record.query_id = 123;
	const result = parseQueryPlan(JSON.stringify(log));
	expect(result.plan?.step.operation).toBe('Hash Join');
	expect(result.plan?.queryId).toBeUndefined();
	expect(result.plan?.warnings).toContain(
		'Some execution metadata is invalid and was omitted. See the original log.'
	);
});

test('rejects excessively deep trees with a usable error instead of overflowing the renderer', () => {
	let plan: Record<string, unknown> = { 'Node Type': 'Result' };
	for (let i = 0; i < 66; i++) plan = { 'Node Type': 'Result', Plans: [plan] };
	expect(parseQueryPlan(queryPlanLog({ 'Query Text': 'select 1', Plan: plan }))).toEqual({
		error: 'This query plan is too large to display as a tree. Use the original log.'
	});
});

test('uses the existing logical workload query scope and filters plan candidates in Loki', () => {
	expect(queryPlansLogQuery('team', 'dev-gcp', 'nav', 'database')).toBe(
		'{service_namespace="team",service_name="database",k8s_cluster_name="dev"} | k8s_container_name=~"^(?:postgres)$" |~ `"message"\\s*:\\s*"duration:\\s*\\d+(?:\\.\\d+)?\\s*ms\\s+plan:`'
	);
});

test('excludes ordinary SQL logs containing both filter words but retains truncated auto_explain candidates', () => {
	const [, pattern] = queryPlansLogQuery('team', 'dev', 'nav', 'db').split(' |~ `');
	const filter = new RegExp(pattern.slice(0, -1));
	const ordinary = JSON.stringify({
		logger: 'postgres',
		record: { message: "duration: 1200 ms statement: SELECT 'duration:', 'plan:'" }
	});
	expect(filter.test(ordinary)).toBe(false);
	expect(filter.test(queryPlanLog())).toBe(true);
	expect(
		filter.test('{"logger":"postgres","record":{"message":"duration: 1234.5 ms plan:\\n{')
	).toBe(true);
});

test('formats the original plan document without rounding identifiers or losing unknown fields and execution metadata', () => {
	const source =
		'{"Query Text":"SELECT \\"braces {,} and spaces\\"","Query Identifier":-9223372036854775807,"Execution Time":138.045678,"Future":{"ids":[9223372036854775807,1.234567890123456789e+50],"empty":{},"list":[]},"Plan":{"Node Type":"Result","Actual Loops":1}}';
	const result = parseQueryPlan(
		JSON.stringify({
			logger: 'postgres',
			record: { message: `duration: 1500 ms plan:\n${source}` }
		})
	);
	expect(result.error).toBeUndefined();
	const exported = result.plan!.json;
	expect(JSON.parse(exported)).toMatchObject({
		'Query Text': 'SELECT "braces {,} and spaces"',
		'Execution Time': 138.045678,
		Future: { empty: {}, list: [] },
		Plan: { 'Node Type': 'Result' }
	});
	expect(exported).toContain('"Query Identifier": -9223372036854775807');
	expect(exported).toContain('      9223372036854775807,\n      1.234567890123456789e+50');
	expect(exported).toContain('\n  "Execution Time": 138.045678,');
	expect(exported).not.toContain('primaryFindings');
});
