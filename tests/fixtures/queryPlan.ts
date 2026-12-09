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
