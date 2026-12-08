import { vi } from 'vitest';
import { load } from './+page';

const loadV0s = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock('$houdini', () => ({ load_TeamV0sCve: loadV0s }));
vi.mock('#lib/utils/pageMeta.js', () => ({ addPageMeta: vi.fn(async () => ({})) }));
vi.mock('$app/state', () => ({ page: {} }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

test('loads the previous team-scoped v0s page with the same CVE filter for packages', async () => {
	await load({
		params: { team: 'example-team', cve: 'GHSA-test' },
		url: new URL(
			'https://console.example.com/team/example-team/vulnerabilities/GHSA-test?v0sBefore=second-page'
		)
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
});
