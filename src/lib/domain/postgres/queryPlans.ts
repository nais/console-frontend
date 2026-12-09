import { buildLokiLogQuery } from '#lib/utils/lokiLogQuery.js';
import { environmentCluster } from '#lib/utils/environmentCluster.js';

export type QueryPlanStep = {
	operation: string;
	details: { label: string; value: string }[];
	metrics: { label: string; value: number }[];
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
};

export type QueryPlanResult = { plan: QueryPlan; error?: never } | { plan?: never; error: string };

const metricFields = {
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
	'Temp Written Blocks': 'Temporary blocks written'
};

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
	'Join Filter': 'Join filter'
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalidPlan(): never {
	throw new Error('The query plan has an unsupported structure or invalid values.');
}

function optionalString(value: unknown): string | undefined {
	if (value === undefined) return undefined;
	if (typeof value !== 'string') invalidPlan();
	return value;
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
		function step(value: unknown, depth = 0): QueryPlanStep {
			if (depth > 64 || ++steps > 1000) {
				throw new Error('This query plan is too large to display as a tree. Use the original log.');
			}
			if (!isRecord(value) || typeof value['Node Type'] !== 'string') invalidPlan();
			const details = Object.entries(detailFields).flatMap(([field, label]) => {
				const text = optionalString(value[field]);
				return text === undefined ? [] : [{ label, value: text }];
			});
			const metrics = Object.entries(metricFields).flatMap(([field, label]) => {
				const number = value[field];
				if (number === undefined) return [];
				if (typeof number !== 'number' || !Number.isFinite(number) || number < 0) invalidPlan();
				return [{ label, value: number }];
			});
			const children = value.Plans;
			if (children !== undefined && !Array.isArray(children)) invalidPlan();
			return {
				operation: value['Node Type'],
				details,
				metrics,
				children: children?.map((child) => step(child, depth + 1)) ?? []
			};
		}
		return {
			plan: {
				durationMs,
				sql: json['Query Text'],
				step: step(json.Plan),
				queryId: optionalString(record.query_id),
				database: optionalString(record.database_name),
				user: optionalString(record.user_name),
				json: JSON.stringify(json, null, 2)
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
	})} |= "duration:" |= "plan:"`;
}
