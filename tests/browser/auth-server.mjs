import { createServer } from 'node:http';

const origin = 'http://127.0.0.1:4176';
process.env.GRAPHQL_ENDPOINT = 'http://127.0.0.1:4177/graphql';
process.env.ORIGIN = origin;
process.env.TENANT_NAME = 'authentication-test';
process.env.LEGACY_DEPLOY_DISABLED = 'false';
const { handler } = await import('../../build/handler.js');
const requests = new Map();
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
	const { operationName } = JSON.parse(body);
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
	if (session !== 'valid' && session !== 'valid-other') {
		json(response, { errors: [{ message: 'Unauthorized' }] });
		return;
	}
	const viewer =
		session === 'valid-other'
			? {
					...user,
					id: 'other-auth-test-user',
					name: 'Other Authentication Test User',
					email: 'other-auth-test@example.com'
				}
			: user;

	switch (operationName) {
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
		case 'TenantActivityLog':
			json(response, {
				data: {
					activityLog: {
						__typename: 'ActivityLogEntryConnection',
						edges: [],
						pageInfo,
						facets: { activityTypes: [], resourceTypes: [], environments: [] }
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
