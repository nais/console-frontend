import { createServer } from 'node:http';

const origin = 'http://127.0.0.1:4176';
process.env.GRAPHQL_ENDPOINT = 'http://127.0.0.1:4177/graphql';
process.env.ORIGIN = origin;
process.env.TENANT_NAME = 'authentication-test';
process.env.LEGACY_DEPLOY_DISABLED = 'false';
const { handler } = await import('../../build/handler.js');
const requests = new Map();
const adminUsers = new Map();
const serviceAccountGrants = new Map();
const pageInfo = {
	__typename: 'PageInfo',
	hasNextPage: false,
	hasPreviousPage: false,
	totalCount: 0,
	startCursor: null,
	endCursor: null,
	pageStart: 0,
	pageEnd: 0
};
const memberships = {
	__typename: 'TeamMemberConnection',
	pageInfo,
	nodes: [],
	edges: []
};
const user = {
	__typename: 'User',
	id: 'auth-test-user',
	name: 'Authentication Test User',
	email: 'auth-test@example.com',
	isAdmin: false,
	teams: memberships
};

const serviceAccountRoles = [
	{ name: 'publisher', description: 'Publish artifacts' },
	{ name: 'auditor', description: 'Inspect audit logs' }
].map((role) => ({ __typename: 'Role', id: role.name, ...role }));

function roleConnection(roles) {
	return {
		__typename: 'RoleConnection',
		pageInfo,
		edges: roles.map((node) => ({ __typename: 'RoleEdge', cursor: node.id, node }))
	};
}

function serviceAccount(id, accountID, change) {
	const key = `${id}:${accountID}`;
	if (!serviceAccountGrants.has(key)) {
		serviceAccountGrants.set(key, new Set([accountID === 'alpha' ? 'auditor' : 'publisher']));
	}
	const granted = serviceAccountGrants.get(key);
	if (change?.grant) granted.add(change.roleName);
	else if (change) granted.delete(change.roleName);
	return {
		__typename: 'ServiceAccount',
		id: accountID,
		name: accountID,
		description: '',
		createdAt: '2026-01-30T12:00:00Z',
		updatedAt: '2026-01-30T12:00:00Z',
		lastUsedAt: null,
		team: null,
		roles: roleConnection(serviceAccountRoles.filter((role) => granted.has(role.name))),
		workloadBindings: {
			__typename: 'ServiceAccountWorkloadBindingConnection',
			pageInfo,
			edges: []
		},
		tokens: { __typename: 'ServiceAccountTokenConnection', pageInfo, edges: [] },
		activityLog: { __typename: 'ActivityLogEntryConnection', pageInfo, edges: [] }
	};
}

function managedUsers(id) {
	if (!adminUsers.has(id)) {
		adminUsers.set(
			id,
			[
				{ ...user, name: 'Admin 00 (Current admin)', isAdmin: true },
				...Array.from({ length: 20 }, (_, index) => {
					const name = `Admin ${String(index + 1).padStart(2, '0')}`;
					return { ...user, id: name, name, email: `admin${index + 1}@example.com`, isAdmin: true };
				}),
				{ ...user, id: 'failure', name: 'Failed change', email: 'failure@example.com' },
				{ ...user, id: 'ordinary', name: 'Ordinary user', email: 'ordinary@example.com' }
			].map((entry) => ({ ...entry, externalID: entry.id, source: 'TENANT' }))
		);
	}
	return adminUsers.get(id);
}

function usersConnection(users, { filter, first, after, before }) {
	const matching = users.filter(
		(user) =>
			(filter.isAdmin === undefined || user.isAdmin === filter.isAdmin) &&
			(!filter.sources || filter.sources.includes(user.source)) &&
			(!filter.query ||
				`${user.name} ${user.email}`.toLowerCase().includes(filter.query.toLowerCase()))
	);
	const start = after ? Number(after) : 0;
	const end = before ? Number(before) - 1 : start + (first ?? 20);
	const entries = matching.slice(start, end);
	return {
		__typename: 'UserConnection',
		edges: entries.map((node) => ({ __typename: 'UserEdge', node })),
		facets: {
			__typename: 'UserFacets',
			sources: [{ __typename: 'UserSourceFacetItem', source: 'TENANT', count: matching.length }],
			isAdmin: [true, false].map((value) => ({
				__typename: 'BooleanFacetItem',
				value,
				count: matching.filter((user) => user.isAdmin === value).length
			}))
		},
		pageInfo: {
			...pageInfo,
			totalCount: matching.length,
			hasPreviousPage: start > 0,
			hasNextPage: end < matching.length,
			startCursor: entries.length ? String(start + 1) : null,
			endCursor: entries.length ? String(start + entries.length) : null,
			pageStart: entries.length ? start + 1 : 0,
			pageEnd: entries.length ? start + entries.length : 0
		}
	};
}

function memberActivityLog({ filter, team }) {
	const edges = [
		['TEAM_MEMBER_ADDED', 'TeamMemberAddedActivityLogEntry', 'teamMemberAdded', 'team-alpha'],
		['TEAM_MEMBER_REMOVED', 'TeamMemberRemovedActivityLogEntry', 'teamMemberRemoved', 'team-beta'],
		['TEAM_MEMBER_SET_ROLE', 'TeamMemberSetRoleActivityLogEntry', 'teamMemberSetRole', 'team-gamma']
	]
		.filter(([type, , , slug]) => filter?.activityTypes?.includes(type) && (!team || team === slug))
		.map(([type, __typename, dataKey, teamMemberTeamSlug]) => ({
			__typename: 'ActivityLogEntryEdge',
			cursor: type,
			node: {
				__typename,
				id: type,
				actor: 'audit@example.com',
				createdAt: '2026-01-30T12:00:00Z',
				environmentName: null,
				message: 'Team membership changed',
				resourceName: teamMemberTeamSlug,
				resourceType: 'TEAM',
				teamSlug: teamMemberTeamSlug,
				teamMemberTeamSlug,
				[dataKey]: {
					__typename: `${__typename}Data`,
					userEmail: 'member@example.com',
					...(dataKey === 'teamMemberRemoved' ? {} : { role: 'MEMBER' })
				}
			}
		}));
	return {
		__typename: 'ActivityLogEntryConnection',
		edges,
		pageInfo: { ...pageInfo, totalCount: edges.length },
		facets: {
			__typename: 'ActivityLogFacets',
			activityTypes: [],
			resourceTypes: [],
			environments: []
		}
	};
}

function workloadConnection(type, { filter, team, first, last, after = '', before }) {
	const workloads = [
		{ name: 'aardvark', environment: 'dev' },
		{ name: 'alpha-prod', environment: 'prod' },
		...Array.from({ length: 101 }, (_, index) => ({
			name: `alpha-${index + 1}`,
			environment: 'dev'
		})),
		{ name: 'beta', environment: 'dev' }
	];
	const matching = workloads.filter(
		({ name, environment }) =>
			name.includes(filter.name) &&
			(!filter.environments || filter.environments.includes(environment))
	);
	const end = before ? Number(before) - 1 : Math.min(Number(after) + first, matching.length);
	const start = before ? Math.max(0, end - last) : Number(after);
	const emptyConnection = (name) => ({ __typename: name, edges: [], pageInfo });
	return {
		__typename: `${type}Connection`,
		edges: matching.slice(start, end).map(({ name, environment }, index) => ({
			__typename: `${type}Edge`,
			cursor: String(start + index + 1),
			node: {
				__typename: type,
				id: `${team}-${type}-${name}`,
				name,
				team: { __typename: 'Team', id: team, slug: team },
				teamEnvironment: {
					__typename: 'TeamEnvironment',
					id: `${team}-${environment}`,
					environment: { __typename: 'Environment', id: environment, name: environment }
				},
				state: 'RUNNING',
				activityLog: { __typename: 'ActivityLogEntryConnection', nodes: [] },
				issues: emptyConnection('IssueConnection'),
				...(type === 'Application'
					? { instances: emptyConnection('ApplicationInstanceConnection') }
					: { schedule: null, runs: emptyConnection('JobRunConnection') })
			}
		})),
		facets: {
			__typename: `${type}Facets`,
			environments: ['dev', 'prod'].map((value) => ({
				__typename: 'StringFacetItem',
				value,
				count: matching.filter(({ environment }) => environment === value).length
			})),
			states: [],
			labels: []
		},
		pageInfo: {
			...pageInfo,
			totalCount: matching.length,
			hasPreviousPage: start > 0,
			hasNextPage: end < matching.length,
			startCursor: start < end ? String(start + 1) : null,
			endCursor: start < end ? String(end) : null,
			pageStart: start < end ? start + 1 : 0,
			pageEnd: start < end ? end : 0
		}
	};
}

function json(response, data, status = 200) {
	response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
	response.end(JSON.stringify(data));
}

async function serve(request, response) {
	const url = new URL(request.url, origin);
	const cookies = new Map(
		(request.headers.cookie ?? '').split(';').map((cookie) => cookie.trim().split('='))
	);
	const id = cookies.get('auth-test-id');
	if (url.pathname === '/_test/requests') {
		json(response, requests.get(url.searchParams.get('id')) ?? []);
		return;
	}
	if (url.pathname === '/oauth2/login') {
		const destination = new URL(url.searchParams.get('redirect_uri') ?? '/', origin);
		if (destination.origin !== origin) throw new Error('Unexpected external test login redirect');
		response.writeHead(303, {
			location: destination.pathname + destination.search + destination.hash,
			'set-cookie': 'session=valid; HttpOnly; SameSite=Lax; Path=/',
			'cache-control': 'no-store'
		});
		response.end();
		return;
	}
	if (url.pathname !== '/graphql') {
		handler(request, response);
		return;
	}

	let body = '';
	for await (const chunk of request) body += chunk;
	if (!body) {
		json(response, { errors: [{ message: 'Unauthorized' }] }, 401);
		return;
	}
	const { operationName, variables } = JSON.parse(body);
	if (id) {
		if (!requests.has(id)) requests.set(id, []);
		requests.get(id).push(operationName);
	}
	const session = cookies.get('session');
	if (session === 'unavailable') {
		json(response, { errors: [{ message: 'API unavailable' }] }, 503);
		return;
	}
	if (session === 'invalid') {
		json(response, { errors: [{ message: 'Unauthorized' }] }, 401);
		return;
	}
	if (session !== 'valid' && session !== 'valid-other' && session !== 'valid-admin') {
		json(response, { errors: [{ message: 'Unauthorized' }] });
		return;
	}
	const entries = session === 'valid-admin' ? managedUsers(id) : [];
	const viewer =
		session === 'valid-other'
			? {
					...user,
					id: 'other-auth-test-user',
					name: 'Other Authentication Test User',
					email: 'other-auth-test@example.com'
				}
			: (entries.find((entry) => entry.id === user.id) ?? user);

	switch (operationName) {
		case 'TeamRoles':
			json(response, {
				data: {
					team: {
						__typename: 'Team',
						id: variables.team,
						postgreses: { __typename: 'PostgresConnection', pageInfo },
						members: { __typename: 'TeamMemberConnection', pageInfo },
						viewerIsOwner: false,
						viewerIsMember: true,
						deletionInProgress: false,
						lastSuccessfulSync: null,
						externalResources: { __typename: 'TeamExternalResources', gitHubTeam: null },
						purpose: ''
					}
				}
			});
			return;
		case 'Secret':
			json(response, {
				data: {
					me: viewer,
					team: {
						__typename: 'Team',
						id: variables.team,
						viewerIsMember: true,
						environment: {
							__typename: 'TeamEnvironment',
							id: 'test-environment',
							secret: {
								__typename: 'Secret',
								id: 'test-secret',
								name: variables.secret,
								keys: ['sample', 'long'],
								labels: [],
								teamEnvironment: { environment: { name: variables.env } },
								workloads: { nodes: [] },
								lastModifiedAt: '2026-01-01T00:00:00Z',
								lastModifiedBy: { name: viewer.name, email: viewer.email },
								activityLog: { edges: [], pageInfo }
							}
						}
					}
				}
			});
			return;
		case 'AdminReconcilerStatus':
			json(response, { data: { reconcilers: { edges: [], pageInfo } } });
			return;
		case 'AdminUsers':
			json(response, { data: { users: usersConnection(entries, variables) } });
			return;
		case 'AdminServiceAccountDetail':
			json(response, {
				data: {
					serviceAccount: serviceAccount(id, variables.id),
					roles: roleConnection(serviceAccountRoles)
				}
			});
			return;
		case 'AssignRoleToServiceAccount':
		case 'RevokeRoleFromServiceAccount': {
			const { serviceAccountID, roleName } = variables.input;
			const grant = operationName === 'AssignRoleToServiceAccount';
			json(response, {
				data: {
					[grant ? 'assignRoleToServiceAccount' : 'revokeRoleFromServiceAccount']: {
						serviceAccount: serviceAccount(id, serviceAccountID, { grant, roleName })
					}
				}
			});
			return;
		}
		case 'AdminGrantUserAdmin':
		case 'AdminRevokeUserAdmin': {
			const target = entries.find((user) => user.email === variables.email);
			if (!viewer.isAdmin || !target || target.id === 'failure') {
				json(response, { errors: [{ message: 'Directory change was rejected.' }] });
				return;
			}
			target.isAdmin = operationName === 'AdminGrantUserAdmin';
			json(response, {
				data: {
					[target.isAdmin ? 'grantUserAdmin' : 'revokeUserAdmin']: { user: target }
				}
			});
			return;
		}
		case 'ConsoleViewer':
		case 'UserTeams':
			json(response, { data: { me: viewer } });
			return;
		case 'UserInfo':
			json(response, {
				data: {
					me: viewer,
					features: {
						__typename: 'Features',
						id: 'auth-test-features',
						unleash: { __typename: 'FeatureUnleash', id: 'unleash', enabled: false },
						valkey: { __typename: 'FeatureValkey', id: 'valkey', enabled: false },
						kafka: { __typename: 'FeatureKafka', id: 'kafka', enabled: false },
						openSearch: { __typename: 'FeatureOpenSearch', id: 'openSearch', enabled: false }
					}
				}
			});
			return;
		case 'OnboardingTeams':
			json(response, { data: { teams: { __typename: 'TeamConnection', edges: [], pageInfo } } });
			return;
		case 'ReconcilerLogs': {
			const { id: reconciler, first, after } = variables;
			if (after === '40') {
				json(response, {
					data: { node: null },
					errors: [
						{ message: 'Team lookup failed', path: ['node', 'errors', 'edges', 0, 'node', 'team'] }
					]
				});
				return;
			}
			const start = Number(after ?? 0);
			const end = Math.min(start + first, 41);
			json(response, {
				data: {
					node: {
						__typename: 'Reconciler',
						id: reconciler,
						displayName: reconciler,
						name: reconciler,
						description: '',
						enabled: true,
						errors: {
							__typename: 'ReconcilerErrorConnection',
							pageInfo: {
								...pageInfo,
								hasNextPage: end < 41,
								hasPreviousPage: start > 0,
								startCursor: String(start + 1),
								endCursor: String(end),
								totalCount: 41,
								pageStart: start + 1,
								pageEnd: end
							},
							edges: Array.from({ length: end - start }, (_, offset) => {
								const position = start + offset + 1;
								const id = `${reconciler}-${position}`;
								return {
									__typename: 'ReconcilerErrorEdge',
									cursor: String(position),
									node: {
										__typename: 'ReconcilerError',
										id,
										correlationID: id,
										createdAt: '2026-01-01T10:00:00Z',
										message: `Reconciler log ${position}`,
										team: { __typename: 'Team', id: 'auth-test-team', slug: 'auth-test-team' }
									}
								};
							})
						}
					}
				}
			});
			return;
		}
		case 'TenantActivityLog':
			json(response, { data: { activityLog: memberActivityLog(variables) } });
			return;
		case 'Applications':
		case 'Jobs':
			json(response, {
				data: {
					team: {
						__typename: 'Team',
						id: variables.team,
						slug: variables.team,
						[operationName.toLowerCase()]: workloadConnection(
							operationName === 'Applications' ? 'Application' : 'Job',
							variables
						)
					}
				}
			});
			return;
		case 'Members':
			json(response, {
				data: {
					team: {
						__typename: 'Team',
						id: variables.team,
						slug: variables.team,
						members: memberships
					}
				}
			});
			return;
		case 'TeamActivityCard':
		case 'ActivityLog':
			json(response, {
				data: {
					team: {
						__typename: 'Team',
						id: variables.team ?? variables.teamSlug,
						slug: variables.team ?? variables.teamSlug,
						activityLog: memberActivityLog({
							...variables,
							team: variables.team ?? variables.teamSlug
						})
					}
				}
			});
			return;
		default:
			throw new Error(`Unexpected authentication-test GraphQL operation: ${operationName}`);
	}
}

function listener(request, response) {
	serve(request, response).catch((error) => {
		console.error(error);
		json(response, { errors: [{ message: 'Authentication test server failed' }] }, 500);
	});
}
const server = createServer(listener);
const api = createServer(listener);
api.listen(4177, '127.0.0.1');
server.listen(4176, '127.0.0.1', () =>
	console.log(`Authentication test server ready at ${origin}`)
);
for (const signal of ['SIGINT', 'SIGTERM']) {
	process.on(signal, () => {
		server.close();
		api.close();
	});
}
