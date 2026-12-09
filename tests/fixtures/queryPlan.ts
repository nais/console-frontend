export const queryPlanDocument = {
	'Query Text': 'SELECT * FROM orders JOIN accounts ON orders.account_id = accounts.id',
	Plan: {
		'Node Type': 'Hash Join',
		'Join Type': 'Inner',
		'Hash Cond': '(orders.account_id = accounts.id)',
		'Plan Rows': 10,
		'Actual Rows': 2,
		'Actual Loops': 1,
		'Shared Hit Blocks': 0,
		'Shared Read Blocks': 12,
		Plans: [
			{
				'Node Type': 'Seq Scan',
				'Relation Name': 'orders',
				'Plan Rows': 100,
				'Actual Rows': 6,
				'Actual Loops': 1
			},
			{
				'Node Type': 'Index Scan',
				'Relation Name': 'accounts',
				'Index Name': 'accounts_pkey',
				'Plan Rows': 1,
				'Actual Rows': 1,
				'Actual Loops': 6
			}
		]
	}
};

export const branchedQueryPlanDocument = {
	'Query Text':
		'SELECT orders.id FROM orders JOIN customers ON orders.customer_id = customers.id JOIN regions ON customers.region_id = regions.id WHERE regions.active ORDER BY orders.total DESC LIMIT 125',
	Plan: {
		'Node Type': 'Limit',
		'Plan Rows': 125,
		'Actual Rows': 125,
		'Actual Loops': 1,
		Plans: [
			{
				'Node Type': 'Sort',
				'Plan Rows': 132,
				'Actual Rows': 125,
				'Actual Loops': 1,
				Plans: [
					{
						'Node Type': 'Hash Join',
						'Hash Cond': '(orders.customer_id = customers.id)',
						'Plan Rows': 66000,
						'Actual Rows': 125,
						'Actual Loops': 1,
						'Shared Hit Blocks': 12481,
						'Shared Read Blocks': 1032,
						'Temp Written Blocks': 0,
						Plans: [
							{
								'Node Type': 'Append',
								'Plan Rows': 100000,
								'Actual Rows': 100000,
								'Actual Loops': 1,
								Plans: [
									{
										'Node Type': 'Seq Scan',
										'Relation Name': 'orders_2025',
										'Actual Rows': 60000,
										'Plan Rows': 60000
									},
									{
										'Node Type': 'Seq Scan',
										'Relation Name': 'orders_2026',
										'Actual Rows': 40000,
										'Plan Rows': 40000
									}
								]
							},
							{
								'Node Type': 'Hash',
								'Actual Rows': 500,
								'Plan Rows': 500,
								Plans: [
									{
										'Node Type': 'Hash Join',
										'Actual Rows': 500,
										'Plan Rows': 500,
										Plans: [
											{
												'Node Type': 'Seq Scan',
												'Relation Name': 'customers',
												'Actual Rows': 50000,
												'Plan Rows': 50000
											},
											{
												'Node Type': 'Hash',
												'Actual Rows': 5,
												'Plan Rows': 5,
												Plans: [
													{
														'Node Type': 'Seq Scan',
														'Relation Name': 'regions',
														'Actual Rows': 5,
														'Plan Rows': 5
													}
												]
											}
										]
									}
								]
							}
						]
					}
				]
			}
		]
	}
};

export function queryPlanLog(document: unknown = queryPlanDocument) {
	return JSON.stringify({
		logger: 'postgres',
		msg: 'record',
		record: {
			message: `duration: 1500.845 ms  plan:\n${JSON.stringify(document, null, 2)}`,
			query_id: '-9223372036854775807',
			database_name: 'app',
			user_name: 'app_user'
		}
	});
}

export const diagnosticQueryPlanDocument = {
	'Query Text':
		'WITH recent AS MATERIALIZED (SELECT * FROM orders) SELECT pg_sleep(1), count(*) FROM recent GROUP BY account_id ORDER BY count(*) DESC LIMIT 15',
	'Planning Time': 3.7,
	Plan: {
		'Node Type': 'Limit',
		'Actual Rows': 15,
		'Plan Rows': 15,
		'Actual Loops': 1,
		'Actual Total Time': 1240,
		Plans: [
			{
				'Node Type': 'Seq Scan',
				'Parent Relationship': 'InitPlan',
				'Subplan Name': 'CTE recent',
				'Relation Name': 'orders',
				'Actual Rows': 200000,
				'Plan Rows': 200000,
				'Actual Loops': 1,
				'Actual Total Time': 90,
				'Shared Read Blocks': 1200
			},
			{
				'Node Type': 'Sort',
				'Parent Relationship': 'Outer',
				'Actual Rows': 15,
				'Plan Rows': 20000,
				'Actual Loops': 1,
				'Actual Total Time': 1230,
				Plans: [
					{
						'Node Type': 'Result',
						'Actual Rows': 100,
						'Plan Rows': 20000,
						'Actual Loops': 1,
						'Actual Total Time': 1102.15,
						Plans: [
							{
								'Node Type': 'Aggregate',
								Strategy: 'Hashed',
								'Actual Rows': 100,
								'Plan Rows': 20000,
								'Actual Loops': 1,
								'Actual Total Time': 120,
								Plans: [
									{
										'Node Type': 'Append',
										'Actual Rows': 200000,
										'Plan Rows': 200000,
										'Actual Loops': 1,
										'Actual Total Time': 100,
										Plans: [
											{
												'Node Type': 'CTE Scan',
												'CTE Name': 'recent',
												'Actual Rows': 200000,
												'Plan Rows': 200000,
												'Actual Loops': 1,
												'Actual Total Time': 90
											},
											{
												'Node Type': 'Index Scan',
												'Relation Name': 'archive',
												'Index Name': 'archive_pkey',
												'Actual Rows': 0,
												'Plan Rows': 10,
												'Actual Loops': 0,
												'Actual Total Time': 0
											},
											{
												'Node Type': 'Result',
												'Parent Relationship': 'SubPlan',
												'Subplan Name': 'SubPlan 2',
												'Actual Rows': 1,
												'Plan Rows': 1,
												'Actual Loops': 1,
												'Actual Total Time': 0.01
											}
										]
									}
								]
							}
						]
					}
				]
			}
		]
	}
};

export const syntheticScreenshotQueryPlanDocument = {
	'Query Text':
		'WITH recent AS MATERIALIZED (SELECT account_id FROM generate_series(1, 200000) AS account_id) SELECT account_id, total, count(*) OVER (ORDER BY account_id) FROM (SELECT account_id % 100 AS account_id, count(*) AS total FROM recent GROUP BY account_id % 100) AS grouped CROSS JOIN (SELECT pg_sleep(1)) AS delay ORDER BY total DESC LIMIT 15',
	'Planning Time': 3.7,
	Plan: {
		'Node Type': 'Limit',
		'Actual Rows': 15,
		'Plan Rows': 15,
		'Actual Loops': 1,
		'Actual Total Time': 1240.429,
		Plans: [
			{
				'Node Type': 'Function Scan',
				'Function Name': 'generate_series',
				'Parent Relationship': 'InitPlan',
				'Subplan Name': 'CTE recent',
				'Actual Rows': 200000,
				'Plan Rows': 200000,
				'Actual Loops': 1,
				'Actual Total Time': 46
			},
			{
				'Node Type': 'Sort',
				'Parent Relationship': 'Outer',
				'Actual Rows': 15,
				'Plan Rows': 20000,
				'Actual Loops': 1,
				'Actual Total Time': 1240,
				Plans: [
					{
						'Node Type': 'WindowAgg',
						'Parent Relationship': 'Outer',
						'Actual Rows': 100,
						'Plan Rows': 20000,
						'Actual Loops': 1,
						'Actual Total Time': 1239,
						Plans: [
							{
								'Node Type': 'Sort',
								'Parent Relationship': 'Outer',
								'Actual Rows': 100,
								'Plan Rows': 20000,
								'Actual Loops': 1,
								'Actual Total Time': 1238,
								Plans: [
									{
										'Node Type': 'Nested Loop',
										'Join Type': 'Inner',
										'Parent Relationship': 'Outer',
										'Actual Rows': 100,
										'Plan Rows': 20000,
										'Actual Loops': 1,
										'Actual Total Time': 1237,
										Plans: [
											{
												'Node Type': 'Result',
												'Parent Relationship': 'Outer',
												'Actual Rows': 1,
												'Plan Rows': 1,
												'Actual Loops': 1,
												'Actual Total Time': 1102.15
											},
											{
												'Node Type': 'Aggregate',
												Strategy: 'Hashed',
												'Parent Relationship': 'Inner',
												'Actual Rows': 100,
												'Plan Rows': 20000,
												'Actual Loops': 1,
												'Actual Total Time': 138,
												Plans: [
													{
														'Node Type': 'CTE Scan',
														'CTE Name': 'recent',
														'Parent Relationship': 'Outer',
														'Actual Rows': 200000,
														'Plan Rows': 200000,
														'Actual Loops': 1,
														'Actual Total Time': 99,
														'Temp Written Blocks': 874
													}
												]
											}
										]
									}
								]
							}
						]
					}
				]
			}
		]
	}
};
