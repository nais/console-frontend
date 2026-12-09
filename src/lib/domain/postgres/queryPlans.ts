import { buildLokiLogQuery } from '#lib/utils/lokiLogQuery.js';
import { environmentCluster } from '#lib/utils/environmentCluster.js';

export type QueryPlanStep = {
	id: string;
	operation: string;
	raw: Record<string, unknown>;
	values: Partial<Record<QueryPlanMetric, number>>;
	details: { label: string; value: string }[];
	children: QueryPlanStep[];
};

export type QueryPlan = {
	durationMs: number;
	sql: string;
	step: QueryPlanStep;
	queryId?: string;
	database?: string;
	user?: string;
	json: string;
	raw: Record<string, unknown>;
	warnings: string[];
};

export type QueryPlanResult = { plan: QueryPlan; error?: never } | { plan?: never; error: string };

export const metricFields = {
	'Plan Rows': 'Estimated rows per loop',
	'Actual Rows': 'Actual rows per loop',
	'Actual Loops': 'Loops',
	'Actual Startup Time': 'Startup time per loop (ms)',
	'Actual Total Time': 'Total time per loop (ms)',
	'Shared Hit Blocks': 'Shared buffer hits',
	'Shared Read Blocks': 'Shared blocks read',
	'Shared Dirtied Blocks': 'Shared blocks dirtied',
	'Shared Written Blocks': 'Shared blocks written',
	'Local Hit Blocks': 'Local buffer hits',
	'Local Read Blocks': 'Local blocks read',
	'Local Dirtied Blocks': 'Local blocks dirtied',
	'Local Written Blocks': 'Local blocks written',
	'Temp Read Blocks': 'Temporary blocks read',
	'Temp Written Blocks': 'Temporary blocks written',
	'Rows Removed by Filter': 'Rows removed by filter per loop',
	'Rows Removed by Join Filter': 'Rows removed by join filter per loop',
	'Rows Removed by Index Recheck': 'Rows removed by index recheck per loop',
	'Startup Cost': 'Startup cost',
	'Total Cost': 'Total cost',
	'Plan Width': 'Estimated row width (bytes)',
	'Sort Space Used': 'Sort space used (kB)',
	'Hash Batches': 'Hash batches',
	'Original Hash Batches': 'Original hash batches',
	'Peak Memory Usage': 'Peak memory usage (kB)',
	'Disk Usage': 'Disk usage (kB)',
	'Workers Planned': 'Workers planned',
	'Workers Launched': 'Workers launched',
	'I/O Read Time': 'I/O read time (ms)',
	'I/O Write Time': 'I/O write time (ms)',
	'Shared I/O Read Time': 'Shared I/O read time (ms)',
	'Shared I/O Write Time': 'Shared I/O write time (ms)',
	'Temp I/O Read Time': 'Temporary I/O read time (ms)',
	'Temp I/O Write Time': 'Temporary I/O write time (ms)'
};

export type QueryPlanMetric = keyof typeof metricFields;

const detailFields = {
	'Join Type': 'Join type',
	Schema: 'Schema',
	'Relation Name': 'Table',
	'Index Name': 'Index',
	Alias: 'Alias',
	Filter: 'Filter',
	'Index Cond': 'Index condition',
	'Hash Cond': 'Hash condition',
	'Merge Cond': 'Merge condition',
	'Join Filter': 'Join filter',
	'Recheck Cond': 'Recheck condition',
	'Parent Relationship': 'Relationship',
	'Subplan Name': 'Subplan',
	'CTE Name': 'CTE',
	'Function Name': 'Function',
	Strategy: 'Strategy',
	'Partial Mode': 'Partial mode',
	'Sort Method': 'Sort method',
	'Sort Space Type': 'Sort space',
	'Sort Key': 'Sort keys',
	'Group Key': 'Group keys'
};

export function queryPlanMetric(step: QueryPlanStep, field: QueryPlanMetric) {
	return step.values[field];
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalidPlan(): never {
	throw new Error('The query plan has an unsupported structure or invalid values.');
}

function formatOriginalJson(source: string) {
	const tokens = source.match(/"(?:\\.|[^"\\])*"|[{}[\],:]|[^\s{}[\],:]+/g)!;
	let depth = 0;
	return tokens
		.map((token, index) => {
			if (token === '{' || token === '[') {
				depth++;
				return (
					token +
					(tokens[index + 1] === (token === '{' ? '}' : ']') ? '' : `\n${'  '.repeat(depth)}`)
				);
			}
			if (token === '}' || token === ']') {
				depth--;
				return (
					(tokens[index - 1] === (token === '}' ? '{' : '[') ? '' : `\n${'  '.repeat(depth)}`) +
					token
				);
			}
			if (token === ',') return `,\n${'  '.repeat(depth)}`;
			return token === ':' ? ': ' : token;
		})
		.join('');
}

export function parseQueryPlan(message: string): QueryPlanResult {
	try {
		const log: unknown = JSON.parse(message);
		if (!isRecord(log) || log.logger !== 'postgres' || !isRecord(log.record)) invalidPlan();
		const record = log.record;
		if (typeof record.message !== 'string') invalidPlan();
		const match = /^duration:\s*(\d+(?:\.\d+)?)\s*ms\s+plan:\s*([\s\S]+)$/.exec(record.message);
		if (!match) invalidPlan();
		const durationMs = Number(match[1]);
		if (!Number.isFinite(durationMs)) invalidPlan();
		const json: unknown = JSON.parse(match[2]);
		if (!isRecord(json) || typeof json['Query Text'] !== 'string') invalidPlan();
		let steps = 0;
		const warnings = new Set<string>();
		function metadata(field: string) {
			const value = record[field];
			if (value === undefined || typeof value === 'string') return value;
			warnings.add('Some execution metadata is invalid and was omitted. See the original log.');
			return undefined;
		}
		function step(value: unknown, id = '0', depth = 0): QueryPlanStep {
			if (depth > 64 || ++steps > 1000) {
				throw new Error('This query plan is too large to display as a tree. Use the original log.');
			}
			if (!isRecord(value) || typeof value['Node Type'] !== 'string') invalidPlan();
			const details = Object.entries(detailFields).flatMap(([field, label]) => {
				const text = value[field];
				if (text === undefined) return [];
				if (typeof text === 'string') return [{ label, value: text }];
				if (Array.isArray(text) && text.every((item) => typeof item === 'string')) {
					return [{ label, value: text.join(', ') }];
				}
				warnings.add(
					'Some optional fields are invalid and were excluded from analysis. The original values remain in the JSON.'
				);
				return [];
			});
			const values: QueryPlanStep['values'] = {};
			for (const field of Object.keys(metricFields) as QueryPlanMetric[]) {
				const number = value[field];
				if (number === undefined) continue;
				if (typeof number !== 'number' || !Number.isFinite(number) || number < 0) {
					warnings.add(
						'Some optional fields are invalid and were excluded from analysis. The original values remain in the JSON.'
					);
				} else values[field] = number;
			}
			const children = value.Plans;
			if (children !== undefined && !Array.isArray(children)) invalidPlan();
			return {
				id,
				operation: value['Node Type'],
				raw: value,
				values,
				details,
				children: children?.map((child, index) => step(child, `${id}.${index}`, depth + 1)) ?? []
			};
		}
		return {
			plan: {
				durationMs,
				sql: json['Query Text'],
				step: step(json.Plan),
				queryId: metadata('query_id'),
				database: metadata('database_name'),
				user: metadata('user_name'),
				raw: json,
				warnings: [...warnings],
				json: formatOriginalJson(match[2])
			}
		};
	} catch (cause) {
		return {
			error:
				cause instanceof SyntaxError
					? 'The query plan log contains invalid JSON. It may have been truncated. Use the original log.'
					: cause instanceof Error
						? cause.message
						: 'The query plan could not be read. Use the original log.'
		};
	}
}

export function queryPlansLogQuery(
	team: string,
	environment: string,
	tenant: string,
	postgres: string
): string {
	return `${buildLokiLogQuery({
		team,
		workload: postgres,
		container: 'postgres',
		cluster: environmentCluster(environment, tenant)
	})} |~ \`"message"\\s*:\\s*"duration:\\s*\\d+(?:\\.\\d+)?\\s*ms\\s+plan:\``;
}
