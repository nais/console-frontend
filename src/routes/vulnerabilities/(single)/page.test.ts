import { JSDOM } from 'jsdom';
import { render } from 'svelte/server';
import { writable } from 'svelte/store';
import type { ComponentProps } from 'svelte';
import Overview from './+page.svelte';
import { load } from './+page';
import { actions } from './+page.server';

const { overview, metadata } = vi.hoisted(() => ({
	overview: vi.fn(async () => ({})),
	metadata: vi.fn(async () => ({ meta: { title: 'Vulnerabilities' } }))
}));
vi.mock('$houdini', () => ({ load_TenantV0sOverview: overview }));
vi.mock('#lib/utils/pageMeta.js', () => ({ addPageMeta: metadata }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path.replace('/(single)', '') }));

test.each([false, true])(
	'preserves My teams in vulnerability lookup when enabled=%s',
	async (myTeams) => {
		const form = new FormData();
		form.set('cve', ' CVE-2018-14719 ');
		if (myTeams) form.set('myTeams', 'true');
		const request = new Request('https://console.example.com/vulnerabilities?/search', {
			method: 'POST',
			body: form
		});
		await expect(
			actions.search!({ request } as Parameters<NonNullable<typeof actions.search>>[0])
		).rejects.toMatchObject({
			status: 303,
			location: `/vulnerabilities/CVE-2018-14719${myTeams ? '?myTeams=true' : ''}`
		});
	}
);

test('starts the overview query without waiting for parent metadata', async () => {
	let resolveMeta!: (value: { meta: { title: string } }) => void;
	metadata.mockReturnValueOnce(new Promise((resolve) => (resolveMeta = resolve)));
	const event = { url: new URL('https://console.example.com/vulnerabilities') } as Parameters<
		typeof load
	>[0];
	const result = load(event);
	expect(overview).toHaveBeenLastCalledWith({ event, blocking: false });
	resolveMeta({ meta: { title: 'Vulnerabilities' } });
	expect(await result).toMatchObject({ interval: '7d', meta: { title: 'Vulnerabilities' } });
});

test.each([
	{ fetching: true, errors: null, loading: true },
	{ fetching: false, errors: [{ message: 'Summary unavailable' }], loading: false }
])(
	'renders explicit overview state for fetching=$fetching',
	async ({ fetching, errors, loading }) => {
		const { body } = await render(Overview, {
			props: {
				data: {
					TenantV0sOverview: writable({ data: null, fetching, errors })
				} as unknown as ComponentProps<typeof Overview>['data'],
				params: {},
				form: null
			}
		});
		const dom = JSDOM.fragment(body);
		expect(dom.querySelector('[aria-label="Loading vulnerability overview"]') !== null).toBe(
			loading
		);
		expect(dom.textContent).not.toContain('No scan results');
		if (errors) expect(dom.textContent).toContain('Summary unavailable');
	}
);

test('keeps the previous overview visible during refresh', async () => {
	const { body } = await render(Overview, {
		props: {
			data: {
				TenantV0sOverview: writable({
					data: {
						vulnerabilityFindings: {
							summary: {
								countsBySeverity: { critical: 0, high: 0, medium: 0, low: 0, unknown: 0 },
								knownExploitedVulnerabilityCount: 0,
								knownExploitedWorkloadCount: 0,
								coverage: {
									totalWorkloads: 0,
									scanned: 0,
									pending: 0,
									noSbom: 0,
									failed: 0,
									unresolvedImage: 0
								}
							}
						}
					},
					fetching: true,
					errors: null
				})
			} as unknown as ComponentProps<typeof Overview>['data'],
			params: {},
			form: null
		}
	});
	expect(body).toContain('Loading vulnerability overview');
	expect(body).toContain('Known exploitation');
	expect(body).toContain('No scan results');
});
