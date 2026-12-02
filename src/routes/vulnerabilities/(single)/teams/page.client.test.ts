import { goto } from '$app/navigation';
import { flushSync, mount, unmount, type ComponentProps } from 'svelte';
import { writable } from 'svelte/store';
import TeamsPage from './+page.svelte';

const { page } = vi.hoisted(() => ({
	page: { url: new URL('https://console.example.com/vulnerabilities/teams') }
}));
vi.mock('$app/state', () => ({ page }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

beforeEach(() => {
	vi.mocked(goto).mockReset();
	page.url = new URL(
		'https://console.example.com/vulnerabilities/teams?v0sTeamsAfter=old&v0sTeamsAfter=current'
	);
});

function renderPage(errors: { message: string }[] | null = null) {
	const summary = {
		coverage: { totalWorkloads: 1, scanned: 1 },
		knownExploitedVulnerabilityCount: 4,
		countsBySeverity: { critical: 1, high: 0, medium: 0, low: 0, unknown: 0 }
	};
	return mount(TeamsPage, {
		target: document.body,
		props: {
			params: {},
			data: {
				TenantV0sTeams: writable({
					data: {
						teams: {
							pageInfo: {
								totalCount: 40,
								pageStart: 21,
								pageEnd: 40,
								hasPreviousPage: true,
								hasNextPage: false,
								endCursor: 'next',
								startCursor: 'previous'
							},
							edges: [{ node: { id: 'nais', slug: 'nais', vulnerabilityFindings: { summary } } }]
						}
					},
					errors,
					fetching: false
				})
			} as unknown as ComponentProps<typeof TeamsPage>['data']
		}
	});
}

function clickSort() {
	[...document.querySelectorAll<HTMLButtonElement>('th button')]
		.find((button) => button.textContent?.includes('Known exploited'))!
		.click();
}

test('keeps active sort after failure and allows retry without duplicate pending requests', async () => {
	let reject!: (error: Error) => void;
	vi.mocked(goto).mockImplementationOnce(
		() =>
			new Promise((_resolve, rejectPromise) => {
				reject = rejectPromise;
			})
	);
	const component = renderPage();
	try {
		flushSync();
		const wrapper = document.querySelector('.wrapper')!;
		const contentCount = wrapper.children.length;
		const table = document.querySelector('table');
		clickSort();
		flushSync();
		clickSort();
		expect(goto).toHaveBeenCalledTimes(1);
		expect(wrapper.getAttribute('aria-busy')).toBe('true');
		expect(wrapper.children.length).toBe(contentCount);
		expect(document.querySelector('table')).toBe(table);
		expect(document.querySelector('th[aria-sort="ascending"]')?.textContent).toContain('Team');
		reject(new Error('Navigation failed'));
		await vi.waitFor(() =>
			expect(document.body.textContent).toContain('Could not update the team list')
		);
		expect(wrapper.getAttribute('aria-busy')).toBe('false');
		expect(page.url.searchParams.getAll('v0sTeamsAfter')).toEqual(['old', 'current']);
		vi.mocked(goto).mockResolvedValueOnce();
		clickSort();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledTimes(2));
		const url = new URL(String(vi.mocked(goto).mock.calls[1]![0]));
		expect(url.searchParams.has('v0sTeamsAfter')).toBe(false);
		expect(url.searchParams.get('teamDirection')).toBe('DESC');
	} finally {
		await unmount(component);
		document.body.replaceChildren();
	}
});

test('recovers a stale ranked cursor from the first page with the same ordering', async () => {
	page.url.searchParams.set('teamSort', 'UNIQUE_KNOWN_EXPLOITED_VULNERABILITIES');
	page.url.searchParams.set('teamDirection', 'DESC');
	const component = renderPage([{ message: 'Team ranking changed; refetch the first page' }]);
	try {
		flushSync();
		expect(document.body.textContent).toContain('Team ranking changed');
		expect(document.querySelector('table')).toBeNull();
		[...document.querySelectorAll<HTMLButtonElement>('button')]
			.find((button) => button.textContent?.trim() === 'First page')!
			.click();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledOnce());
		const url = new URL(String(vi.mocked(goto).mock.calls[0]![0]));
		expect(url.searchParams.has('v0sTeamsAfter')).toBe(false);
		expect(url.searchParams.get('teamSort')).toBe('UNIQUE_KNOWN_EXPLOITED_VULNERABILITIES');
		expect(url.searchParams.get('teamDirection')).toBe('DESC');
	} finally {
		await unmount(component);
		document.body.replaceChildren();
	}
});
