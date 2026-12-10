import type { TeamV0sOverview$result } from '$houdini';
import { Kind, parse, print } from 'graphql';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { get, writable } from 'svelte/store';
import { afterEach, describe, expect, it, vi } from 'vitest';

const loadV0s = vi.hoisted(() => vi.fn(async () => ({ TeamV0sOverview: {} })));
vi.mock('$houdini', async (importOriginal) => ({
	...(await importOriginal<typeof import('$houdini')>()),
	load_TeamV0sOverview: loadV0s
}));
vi.mock('#lib/utils/pageMeta.js', () => ({ addPageMeta: vi.fn(async () => ({})) }));
vi.mock('$app/env', () => ({ browser: false, building: false, dev: false }));
vi.mock('$app/environment', () => ({ browser: false, building: false }));
vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	invalidateAll: vi.fn(),
	afterNavigate: vi.fn()
}));
vi.mock('$app/state', () => ({
	page: {
		url: new URL('https://console.example.com/team/mango-panda/vulnerabilities'),
		data: { tenantName: 'nais' }
	}
}));
vi.mock('$app/paths', () => ({
	resolve: (route: string, params: Record<string, string>) =>
		route
			.replace(/\/\(\w+\)/g, '')
			.replace(/\[(\w+)\]/g, (_, key: string) => encodeURIComponent(params[key]))
}));

import TeamV0sWorkloads from '#lib/domain/vulnerability/TeamV0sWorkloads.svelte';
import { load } from './+page';

function event(query = ''): Parameters<typeof load>[0] {
	return {
		params: { team: 'example' },
		url: new URL(`https://console.example.com/team/example/vulnerabilities${query}`),
		untrack: (fn: () => unknown) => fn()
	} as Parameters<typeof load>[0];
}

afterEach(() => vi.clearAllMocks());

describe('team vulnerability workload view', () => {
	it('loads only v0s with the selected environment, labels and server sort', async () => {
		await load(
			event(
				'?environment=dev&labels=owner%3Ateam&workloadSort=VULNERABILITY_UNIQUE_HIGH&workloadDirection=ASC&v0sWorkloadsAfter=next'
			)
		);

		expect(loadV0s).toHaveBeenCalledWith(
			expect.objectContaining({
				blocking: true,
				variables: {
					team: 'example',
					environments: ['dev'],
					labels: [{ key: 'owner', value: 'team' }],
					scanStatuses: null,
					orderBy: { field: 'VULNERABILITY_UNIQUE_HIGH', direction: 'ASC' },
					first: 25,
					after: 'next',
					last: null,
					before: null
				}
			})
		);
	});

	it('filters scan statuses on the server and ignores duplicates and unknown values', async () => {
		const result = await load(event('?environment=prod&scanStatus=FAILED,NO_SBOM,FAILED,invalid'));
		expect(result.selection.scanStatuses).toEqual(['FAILED', 'NO_SBOM']);
		expect(loadV0s).toHaveBeenLastCalledWith(
			expect.objectContaining({
				variables: expect.objectContaining({
					environments: ['prod'],
					scanStatuses: ['FAILED', 'NO_SBOM']
				})
			})
		);
	});

	it('loads only the backward page when both v0s cursors are present', async () => {
		const result = await load(
			event('?v0sWorkloadsPageSize=50&v0sWorkloadsBefore=previous&v0sWorkloadsAfter=next')
		);

		expect(result.pageSize).toBe(50);
		expect(loadV0s).toHaveBeenCalledWith(
			expect.objectContaining({
				variables: expect.objectContaining({
					first: null,
					after: null,
					last: 50,
					before: 'previous'
				})
			})
		);
	});

	it.each([
		{ requested: '50', expected: 50 },
		{ requested: '500', expected: 25 }
	])(
		'uses $expected rows for forward pagination with size $requested',
		async ({ requested, expected }) => {
			const result = await load(event(`?v0sWorkloadsPageSize=${requested}&v0sWorkloadsAfter=next`));

			expect(result.pageSize).toBe(expected);
			expect(loadV0s).toHaveBeenCalledWith(
				expect.objectContaining({
					variables: expect.objectContaining({ first: expected, after: 'next' })
				})
			);
		}
	);

	it.each([
		{ totalCount: 0, message: 'No workloads match the selection.', showRows: false },
		{ totalCount: 5, message: 'No workloads on this page.', showRows: false },
		{ totalCount: 3, message: 'Threat signals', showRows: true }
	])('renders the workload table state: $message', async ({ totalCount, message, showRows }) => {
		const { TeamV0sOverviewStore } = await vi.importActual<typeof import('$houdini')>('$houdini');
		const store = new TeamV0sOverviewStore();
		const data: TeamV0sOverview$result = {
			team: {
				applications: { facets: null },
				jobs: { facets: null },
				environments: [],
				vulnerabilityFindings: {
					summary: {
						' $fragments': { V0sSelectionSummary: {} },
						countsBySeverity: { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 },
						knownExploitedVulnerabilityCount: 0,
						knownExploitedWorkloadCount: 0,
						coverage: {
							totalWorkloads: totalCount,
							scanned: 0,
							noSbom: 0,
							pending: totalCount,
							failed: 0,
							unresolvedImage: 0
						}
					}
				},
				workloads: {
					nodes: showRows
						? (['SCANNED', 'PENDING', 'SCANNED'] as const).map((status, index) => ({
								__typename: index === 2 ? 'Job' : 'Application',
								id: `workload-${index}`,
								name: ['api', 'worker', 'frontend'][index],
								team: { slug: 'example' },
								teamEnvironment: { environment: { name: 'dev' } },
								vulnerabilityOverview: {
									' $fragments': { V0sWorkloadOverview: {} },
									coverage: { status, error: null, scannedAt: null },
									knownExploitedVulnerabilityCount: index === 2 ? 0 : 1,
									countsBySeverity: { critical: 3, high: 0, medium: 0, low: 0, unknown: 2 }
								}
							}))
						: [],
					pageInfo: {
						totalCount,
						hasPreviousPage: false,
						hasNextPage: totalCount > 0 && !showRows,
						pageStart: 0,
						pageEnd: 0,
						startCursor: null,
						endCursor: totalCount && !showRows ? 'next' : null
					}
				}
			}
		};
		const { body } = await render(TeamV0sWorkloads, {
			props: {
				store: Object.assign(store, writable({ ...get(store), data, fetching: false })),
				team: 'example',
				pageSize: 25,
				selection: { environmentName: null, labels: [] },
				orderBy: { field: 'NAME', direction: 'ASC' }
			}
		});
		expect(body).toContain(message);
		const dom = JSDOM.fragment(body);
		expect(dom.querySelector('.layout-two-column .layout-sidebar')).not.toBeNull();
		expect(dom.querySelector('.layout-sidebar legend')?.textContent).toBe('Environment');
		expect(dom.querySelector('input[type="radio"][value=""]')?.hasAttribute('checked')).toBe(true);
		expect(dom.querySelector('[aria-haspopup="menu"]')).toBeNull();
		const pager = dom.querySelector('.pagination');
		if (showRows) {
			const rows = dom.querySelectorAll<HTMLTableRowElement>('tbody tr');
			expect(rows[0]?.querySelector('[role="img"][aria-label="Scanned"]')).not.toBeNull();
			expect(rows[0]?.querySelector('a.severity-badge.CRITICAL')?.getAttribute('href')).toBe(
				'/team/example/dev/app/api/vulnerabilities?suppressed=EXCLUDE'
			);
			expect(rows[0]?.querySelector('a.severity-badge.UNASSIGNED')?.textContent?.trim()).toBe('2');
			expect(
				rows[0]
					?.querySelector('a[aria-label="1 known exploited vulnerabilities"]')
					?.getAttribute('href')
			).toBe('/team/example/dev/app/api/vulnerabilities?suppressed=EXCLUDE');
			expect(rows[1]?.querySelector('[role="img"][aria-label="Scan pending"]')).not.toBeNull();
			expect(rows[1]?.querySelector('a.severity-badge')).toBeNull();
			expect(rows[1]?.textContent).not.toContain('0');
			expect(rows[1]?.cells[2]?.textContent?.trim()).toBe('—');
			expect(rows[2]?.cells[2]?.textContent?.trim()).toBe('0');
			expect(rows[2]?.cells[2]?.querySelector('a')).toBeNull();
			expect(rows[2]?.querySelector('a.severity-badge.CRITICAL')?.getAttribute('href')).toBe(
				'/team/example/dev/job/frontend/vulnerabilities?suppressed=EXCLUDE'
			);
		}
		if (totalCount > 0 && !showRows) {
			expect(body).not.toContain('No workloads match the selection.');
			expect(pager?.textContent).toContain(`of ${totalCount}`);
			expect(
				pager?.querySelector('button[aria-label="Previous page"]')?.getAttribute('aria-disabled')
			).toBe('true');
			expect(
				pager?.querySelector('button[aria-label="Next page"]')?.getAttribute('aria-disabled')
			).toBeNull();
		} else {
			expect(pager?.querySelector('select')?.value).toBe('25');
			expect(pager?.querySelector('button')).toBeNull();
		}
	});

	it('uses the same environment and labels for the v0s summary and workload selection', () => {
		const query = parse(readFileSync(new URL('./overview-v0s.gql', import.meta.url), 'utf8'));
		const operation = query.definitions.find((node) => node.kind === Kind.OPERATION_DEFINITION);
		const team = operation?.selectionSet.selections.find(
			(node) => node.kind === Kind.FIELD && node.name.value === 'team'
		);
		if (team?.kind !== Kind.FIELD) throw new Error('Missing team selection');
		const filter = (field: string, arg: string) => {
			const node = team.selectionSet?.selections.find(
				(selection) => selection.kind === Kind.FIELD && selection.name.value === field
			);
			return node?.kind === Kind.FIELD
				? node.arguments?.find(({ name }) => name.value === arg)?.value
				: undefined;
		};
		const workloadFilter = filter('workloads', 'filter');
		expect(workloadFilter).toMatchObject({
			kind: Kind.OBJECT,
			fields: [
				{
					name: { value: 'environments' },
					value: { kind: Kind.VARIABLE, name: { value: 'environments' } }
				},
				{ name: { value: 'labels' }, value: { kind: Kind.VARIABLE, name: { value: 'labels' } } },
				{
					name: { value: 'vulnerabilityCoverageStatuses' },
					value: { kind: Kind.VARIABLE, name: { value: 'scanStatuses' } }
				}
			]
		});
		if (workloadFilter?.kind !== Kind.OBJECT) throw new Error('Missing workload scope');
		const findingScope = {
			...workloadFilter,
			fields: workloadFilter.fields.filter(
				(field) => field.name.value !== 'vulnerabilityCoverageStatuses'
			)
		};
		const summaryFilter = filter('vulnerabilityFindings', 'filter');
		if (!summaryFilter || !workloadFilter) throw new Error('Missing workload scope');
		expect(print(summaryFilter)).toBe(print(findingScope));
		const appFacetsFilter = filter('applications', 'filter');
		if (!appFacetsFilter) throw new Error('Missing application facet scope');
		expect(print(appFacetsFilter)).toBe(print(findingScope));
		const jobFacetsFilter = filter('jobs', 'filter');
		if (jobFacetsFilter?.kind !== Kind.OBJECT) throw new Error('Missing job facet scope');
		expect(
			print({
				...jobFacetsFilter,
				fields: jobFacetsFilter.fields.filter((f) => f.name.value !== 'name')
			})
		).toBe(print(findingScope));
	});
});
