import {
	CVEWorkloadOrderField,
	TeamCVEPageStore,
	TeamCVEWorkloadsStore,
	type TeamCVEPage$result,
	type TeamCVEWorkloads$result
} from '$houdini';
import type { ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import { get, readable } from 'svelte/store';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TeamCvePage from './+page.svelte';

const { loadPage, loadWorkloads, loadV0s, pageUrl } = vi.hoisted(() => ({
	loadPage: vi.fn(async () => ({})),
	loadWorkloads: vi.fn(async () => ({})),
	loadV0s: vi.fn(async () => ({})),
	pageUrl: new URL('https://console.example.com/team/example-team/vulnerabilities/CVE-2022-22965')
}));

vi.mock('$houdini', async (importOriginal) => {
	const { readable } = await import('svelte/store');
	return {
		...(await importOriginal<typeof import('$houdini')>()),
		graphql: () => ({}),
		fragment: (data: unknown) => readable(data),
		load_TeamCVEPage: loadPage,
		load_TeamCVEWorkloads: loadWorkloads,
		load_TeamV0sCve: loadV0s
	};
});
vi.mock('#lib/utils/pageMeta.js', () => ({ addPageMeta: vi.fn(async () => ({})) }));
vi.mock('$app/env', () => ({ browser: false, building: false, dev: false }));
vi.mock('$app/environment', () => ({ browser: false, building: false }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/state', () => ({
	page: {
		url: pageUrl,
		data: { tenantName: 'nais' }
	}
}));

import { load } from './+page';

test('loads the previous team-scoped v0s page with the same CVE filter for packages', async () => {
	await load({
		params: { team: 'example-team', cve: 'GHSA-test' },
		url: new URL(`${pageUrl}?v0sBefore=second-page`),
		parent: async () => ({ v0sVulnerabilities: true })
	} as Parameters<typeof load>[0]);

	const filter = { vulnerabilityIdentifiers: ['GHSA-test'], suppressed: 'INCLUDE' };
	expect(loadV0s).toHaveBeenCalledWith(
		expect.objectContaining({
			blocking: true,
			variables: {
				team: 'example-team',
				identifier: 'GHSA-test',
				filter,
				rowFilter: filter,
				first: null,
				after: null,
				last: 25,
				before: 'second-page'
			}
		})
	);
	expect(loadPage).not.toHaveBeenCalled();
	expect(loadWorkloads).not.toHaveBeenCalled();
});

type Finding = TeamCVEWorkloads$result['cve']['workloads']['edges'][number]['node'];

function finding(name: string, environment: string, vulnerabilityId = 'shared'): Finding {
	return {
		id: `${name}-${environment}`,
		workload: {
			__typename: 'Application',
			id: name,
			name,
			team: { slug: 'example-team' },
			teamEnvironment: { environment: { name: environment } },
			image: { name: 'registry.example/app', tag: 'v1', digest: null }
		},
		vulnerability: {
			id: vulnerabilityId,
			identifier: 'CVE-2022-22965',
			severity: 'HIGH',
			package: 'pkg:maven/example@1.0',
			remediation: { fixVersion: '2.0' },
			suppression: null
		}
	};
}

afterEach(() => vi.restoreAllMocks());

async function renderFindings(
	sort: string,
	nodes: Finding[],
	viewerIsMember = false,
	riskAssessment: TeamCVEPage$result['cve']['riskAssessment'] = {
		cvssScore: null,
		hasKevEntry: false,
		epssScore: null
	}
) {
	pageUrl.search = `?sort=${sort}`;
	const details = new TeamCVEPageStore();
	const initialDetails = get(details);
	vi.spyOn(details, 'subscribe').mockImplementation(
		readable<typeof initialDetails>({
			...initialDetails,
			fetching: false,
			data: {
				cve: {
					id: 'cve',
					identifier: 'CVE-2022-22965',
					title: '',
					description: '',
					severity: 'HIGH',
					detailsLink: '',
					riskAssessment
				},
				team: { viewerIsMember }
			}
		}).subscribe
	);
	const workloads = new TeamCVEWorkloadsStore();
	const initial = get(workloads);
	vi.spyOn(workloads, 'subscribe').mockImplementation(
		readable<typeof initial>({
			...initial,
			data: {
				cve: {
					id: 'cve',
					workloads: {
						impact: null,
						pageInfo: {
							totalCount: nodes.length,
							hasNextPage: false,
							hasPreviousPage: false,
							startCursor: null,
							endCursor: null
						},
						edges: nodes.map((node) => ({ node, cursor: node.id }))
					}
				}
			}
		}).subscribe
	);
	return render(TeamCvePage, {
		props: {
			params: { team: 'example-team', cve: 'CVE-2022-22965' },
			data: {
				TeamCVEPage: details,
				TeamCVEWorkloads: workloads,
				teamSlug: 'example-team',
				cveIdentifier: 'CVE-2022-22965',
				rows: 25
			} as ComponentProps<typeof TeamCvePage>['data']
		}
	});
}

describe('team CVE grouping', () => {
	it('keeps remediation without operational priority or latest version', async () => {
		const { body } = await renderFindings('PACKAGE-ASC', [finding('alpha', 'dev')]);
		expect(body).toContain('Fixed in');
		expect(body).toContain('2.0');
		expect(body).not.toContain('Operational priority');
		expect(body).not.toContain('Latest version');
	});

	it.each([0, 7.5])('keeps CVSS %s and zero EPSS alongside KEV', async (cvssScore) => {
		const { body } = await renderFindings('PACKAGE-ASC', [finding('alpha', 'dev')], false, {
			cvssScore,
			hasKevEntry: true,
			epssScore: 0
		});
		expect(body).toContain('Severity: HIGH');
		expect(body).toContain(`CVSS: ${cvssScore.toFixed(1)}`);
		expect(body).toContain('Known exploited');
		expect(body).toContain('EPSS 0.0%');
		expect(body).not.toContain('Operational priority');
		expect(body).not.toContain('Priority:');
	});

	it('does not invent missing CVSS or exploitation signals', async () => {
		const { body } = await renderFindings('PACKAGE-ASC', []);
		expect(body).toContain('Severity: HIGH');
		expect(body).not.toContain('CVSS:');
		expect(body).not.toContain('Known exploited');
		expect(body).not.toContain('EPSS 0.0%');
	});

	it.each([
		['WORKLOAD-ASC', [finding('alpha', 'dev'), finding('beta', 'dev')], ['alpha', 'beta']],
		['WORKLOAD-DESC', [finding('beta', 'dev'), finding('alpha', 'dev')], ['beta', 'alpha']],
		['ENVIRONMENT-ASC', [finding('alpha', 'dev'), finding('beta', 'prod')], ['dev', 'prod']],
		['PACKAGE-ASC', [finding('alpha', 'dev'), finding('beta', 'prod')], ['pkg:maven/example@1.0']]
	] as const)(
		'groups %s by the selected field while preserving API order',
		async (sort, nodes, expected) => {
			const { body } = await renderFindings(sort, [...nodes]);
			const headings = [...body.matchAll(/<h3\b[^>]*>[\s\S]*?<\/h3>/g)].map(([html]) => html);
			expect(headings).toHaveLength(expected.length);
			expected.forEach((heading, index) => {
				expect(headings[index]).toContain(`>${heading}<`);
			});
			expect(body).toContain('alpha');
			expect(body).toContain('beta');
			expect(body).toContain('pkg:maven/example@1.0');
		}
	);

	it('keeps distinct vulnerabilities visible within a selected workload group', async () => {
		const first = finding('alpha', 'dev', 'first');
		const second = finding('alpha', 'prod', 'second');
		const { body } = await renderFindings('WORKLOAD-ASC', [first, second]);
		expect([...body.matchAll(/<h3\b/g)]).toHaveLength(1);
		expect(body).toContain('/team/example-team/dev/app/alpha');
		expect(body).toContain('/team/example-team/prod/app/alpha');
	});

	it('renders one flat row per finding with its own image and remediation', async () => {
		const first = finding('alpha', 'dev');
		const other = finding('beta', 'prod');
		if (other.workload.__typename !== 'Application') throw new Error('Expected application');
		const second: Finding = {
			...other,
			workload: {
				...other.workload,
				image: { name: 'registry.example/other', tag: 'v2', digest: null }
			},
			vulnerability: {
				...other.vulnerability,
				remediation: { fixVersion: '4.0' }
			}
		};
		const { body } = await renderFindings('PACKAGE-ASC', [first, second]);
		const rows = body.split(/class="workload-container\b[^"]*"/).slice(1);
		expect(rows).toHaveLength(2);
		expect(rows[0]).toContain('/team/example-team/dev/app/alpha');
		expect(rows[0]).toContain('registry.example/app:v1');
		expect(rows[0]).toContain('2.0');
		expect(rows[1]).toContain('/team/example-team/prod/app/beta');
		expect(rows[1]).toContain('registry.example/other:v2');
		expect(rows[1]).toContain('4.0');
	});

	it.each([true, false])(
		'keeps suppression checkboxes restricted to team members: %s',
		async (member) => {
			const active = finding('alpha', 'dev');
			const suppressed = {
				...finding('beta', 'prod', 'suppressed'),
				vulnerability: {
					...finding('beta', 'prod', 'suppressed').vulnerability,
					suppression: { state: 'FALSE_POSITIVE' as const }
				}
			};
			const { body } = await renderFindings('WORKLOAD-ASC', [active, suppressed], member);
			const checkboxes = [...body.matchAll(/<input\b[^>]*type="checkbox"[^>]*>/g)].map(
				([input]) => input
			);
			expect(checkboxes).toHaveLength(member ? 3 : 0);
			if (member) {
				const rows = body.split(/class="workload-container\b[^"]*"/).slice(1);
				expect(rows[0]).not.toMatch(/<input\b[^>]*type="checkbox"[^>]*\sdisabled(?:\s|=|>)/);
				expect(rows[1]).toMatch(/<input\b[^>]*type="checkbox"[^>]*\sdisabled(?:\s|=|>)/);
				expect(body).toContain('Select all for this team');
				expect(body).toContain('Select all workloads with package');
			}
		}
	);

	it.each(Object.values(CVEWorkloadOrderField))(
		'loads %s ordering without dropping the team filter',
		async (field) => {
			for (const direction of ['ASC', 'DESC']) {
				const url = new URL(
					`https://console.example.com/team/example-team/vulnerabilities/CVE-2022-22965?sort=${field}-${direction}`
				);
				await load({
					params: { team: 'example-team', cve: 'CVE-2022-22965' },
					parent: async () => ({ v0sVulnerabilities: false }),
					url
				} as Parameters<typeof load>[0]);
				expect(loadWorkloads).toHaveBeenLastCalledWith({
					event: expect.anything(),
					variables: {
						identifier: 'CVE-2022-22965',
						first: 25,
						filter: { teamSlugs: ['example-team'] },
						orderBy: { field, direction }
					}
				});
			}
		}
	);
});
