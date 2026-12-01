import { render } from 'svelte/server';
import { JSDOM } from 'jsdom';
import TeamSummary from './TeamSummary.svelte';

describe('TeamSummary', () => {
	test('links to vulnerabilities without reporting a retired Urgent count', async () => {
		const { body } = await render(TeamSummary, { props: { teamSlug: 'test-team' } });

		expect(body).not.toContain('Urgent issues');
		expect(body).toContain('href="/team/test-team/vulnerabilities"');
		expect(body).toContain('View vulnerabilities');
	});

	test.each([
		{ scanned: 52, kev: 5, critical: 58, value: '5', label: 'Known exploited' },
		{ scanned: 58, kev: 0, critical: 0, value: '0', label: 'Known exploited' },
		{ scanned: 0, kev: 0, critical: 0, value: '—', label: 'No workloads scanned' }
	])(
		'distinguishes measured KEV counts from unscanned workloads ($scanned scans)',
		async ({ scanned, kev, critical, value, label }) => {
			const { body } = await render(TeamSummary, {
				props: {
					teamSlug: 'test-team',
					vulnerabilitySummary: {
						knownExploitedVulnerabilityCount: kev,
						countsBySeverity: { critical },
						coverage: { scanned, totalWorkloads: 58 }
					}
				}
			});
			const card = JSDOM.fragment(body).querySelector('a[href="/team/test-team/vulnerabilities"]');
			expect(card?.querySelector('.metric-value')?.textContent?.trim()).toBe(value);
			expect(card?.querySelector('.metric-label')?.textContent?.trim()).toBe(label);
			if (scanned) {
				expect(
					card?.querySelectorAll('.metric-label')[1]?.textContent?.replace(/\s+/g, ' ').trim()
				).toBe(`${critical} critical · ${scanned} / 58 workloads scanned`);
			}
			expect(card?.classList.contains('danger')).toBe(critical > 0);
		}
	);

	test('keeps vulnerability errors local to the card', async () => {
		const { body } = await render(TeamSummary, {
			props: { teamSlug: 'test-team', criticalIssues: 1, vulnerabilitiesFailed: true }
		});
		expect(body).toContain('Vulnerability data unavailable');
		expect(body).toContain('href="/team/test-team/issues"');
	});
});
