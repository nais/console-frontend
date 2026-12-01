import { vi } from 'vitest';
import { load } from './+page';

const loadV0s = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock('$houdini', () => ({ load_GlobalV0sCve: loadV0s }));
vi.mock('#lib/utils/pageMeta.js', () => ({ addPageMeta: vi.fn(async () => ({})) }));
vi.mock('$app/state', () => ({ page: {} }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

test('preserves My teams for v0s affected workloads without narrowing package lookups by team', async () => {
	await load({
		params: { cve: 'CVE-2026-1234' },
		url: new URL(
			'https://console.example.com/vulnerabilities/CVE-2026-1234?myTeams=true&v0sAfter=next&after=legacy'
		)
	} as Parameters<typeof load>[0]);

	const rowFilter = { vulnerabilityIdentifiers: ['CVE-2026-1234'], suppressed: 'INCLUDE' };
	expect(loadV0s).toHaveBeenCalledWith(
		expect.objectContaining({
			variables: {
				identifier: 'CVE-2026-1234',
				rowFilter,
				filter: { ...rowFilter, teamScope: { memberOfViewer: true } },
				first: 25,
				after: 'next',
				last: null,
				before: null
			}
		})
	);
});
