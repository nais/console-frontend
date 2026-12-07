import { goto } from '$app/navigation';
import { UserInfoStore, V0sCveListStore, type V0sCveList$result } from '$houdini';
import { flushSync, mount, unmount } from 'svelte';
import { get, writable } from 'svelte/store';
import CvesPage from './+page.svelte';

const { page } = vi.hoisted(() => ({
	page: {
		url: new URL('https://console.example.com/vulnerabilities/cves'),
		data: {}
	}
}));
vi.mock('$app/state', () => ({ page }));
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/env', () => ({ browser: true, building: false, dev: false }));
vi.mock('$app/environment', () => ({ browser: true, building: false, dev: false }));

beforeEach(() => {
	vi.stubGlobal('matchMedia', () => ({
		matches: false,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	}));
	vi.mocked(goto).mockReset();
	page.url = new URL(
		'https://console.example.com/vulnerabilities/cves?myTeams=true&v0sAfter=old&v0sAfter=current&v0sBefore=previous'
	);
});

afterEach(() => vi.unstubAllGlobals());

function renderPage() {
	const data: V0sCveList$result = {
		vulnerabilityFindings: {
			summary: { coverage: { totalWorkloads: 4, scanned: 4 } },
			vulnerabilities: {
				nodes: [
					{
						vulnerabilityIdentifier: 'CVE-2026-1234',
						severity: 'HIGH',
						affectedWorkloadCount: 4,
						vulnerability: null
					}
				],
				pageInfo: {
					totalCount: 40,
					pageStart: 21,
					pageEnd: 40,
					hasPreviousPage: true,
					hasNextPage: false,
					endCursor: 'next',
					startCursor: 'previous'
				}
			}
		}
	};
	const store = new V0sCveListStore();
	Object.assign(store, writable({ ...get(store), data, errors: null, fetching: false }));
	return mount(CvesPage, {
		target: document.body,
		props: {
			params: {},
			data: {
				V0sCveList: store,
				hasSession: true,
				loginPath: null,
				UserInfo: new UserInfoStore(),
				AdminReconcilerStatus: null,
				reconcilerStatusError: null,
				isAdmin: false,
				legacyDeployDisabled: false,
				tenantName: 'test',
				githubOrganization: 'test',
				theme: 'light',
				holidaySeason: false,
				holidayThemeDisabled: false,
				userAgent: '',
				meta: {}
			}
		}
	});
}

test('sorts from supported headers, preserves scope and resets both cursor directions', async () => {
	vi.mocked(goto).mockResolvedValue();
	const component = renderPage();
	try {
		flushSync();
		expect([...document.querySelectorAll('th button')].map((el) => el.textContent?.trim())).toEqual(
			['Identifier', 'Severity', 'Affected workloads']
		);
		expect(document.querySelector('th[aria-sort="descending"]')?.textContent).toContain('Severity');
		expect(document.querySelector('[aria-haspopup="menu"]')).toBeNull();
		document.querySelector<HTMLButtonElement>('th button')!.click();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledOnce());
		const url = new URL(String(vi.mocked(goto).mock.calls[0]![0]), page.url);
		expect(url.searchParams.get('sort')).toBe('IDENTIFIER-ASC');
		expect(url.searchParams.get('myTeams')).toBe('true');
		expect(url.searchParams.has('v0sAfter')).toBe(false);
		expect(url.searchParams.has('v0sBefore')).toBe(false);
	} finally {
		await unmount(component);
		document.body.replaceChildren();
	}
});

test('keeps content stable while sorting and supports retry after navigation failure', async () => {
	let reject!: (error: Error) => void;
	vi.mocked(goto).mockImplementationOnce(
		() => new Promise((_resolve, rejectPromise) => (reject = rejectPromise))
	);
	const component = renderPage();
	try {
		flushSync();
		const section = document.querySelector('section')!;
		const contentCount = section.children.length;
		const table = document.querySelector('table');
		const button = document.querySelector<HTMLButtonElement>('th button')!;
		button.click();
		flushSync();
		button.click();
		expect(goto).toHaveBeenCalledOnce();
		expect(section.getAttribute('aria-busy')).toBe('true');
		expect(section.children.length).toBe(contentCount);
		expect(document.querySelector('table')).toBe(table);
		reject(new Error('Navigation failed'));
		await vi.waitFor(() =>
			expect(document.body.textContent).toContain('Could not update the CVE list')
		);
		expect(section.getAttribute('aria-busy')).toBe('false');
		expect(document.querySelector('th[aria-sort="descending"]')?.textContent).toContain('Severity');
		vi.mocked(goto).mockResolvedValueOnce();
		button.click();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledTimes(2));
	} finally {
		await unmount(component);
		document.body.replaceChildren();
	}
});

test.each(['Critical', 'Only known exploited (KEV)', 'Only with fix'])(
	'filters by %s, preserving existing criteria and resetting both cursors',
	async (label) => {
		page.url.searchParams.set('severity', 'HIGH');
		page.url.searchParams.set('sort', 'IDENTIFIER-ASC');
		vi.mocked(goto).mockResolvedValue();
		const component = renderPage();
		try {
			flushSync();
			const input = document.getElementById(
				[...document.querySelectorAll('label')].find(
					(element) => element.textContent?.trim() === label
				)!.htmlFor
			) as HTMLInputElement;
			input.click();
			await vi.waitFor(() => expect(goto).toHaveBeenCalledOnce());
			const params = new URL(String(vi.mocked(goto).mock.calls[0]![0]), page.url).searchParams;
			expect(params.get('myTeams')).toBe('true');
			expect(params.get('sort')).toBe('IDENTIFIER-ASC');
			expect(params.has('v0sAfter')).toBe(false);
			expect(params.has('v0sBefore')).toBe(false);
			expect(params.get('severity')).toBe(label === 'Critical' ? 'HIGH,CRITICAL' : 'HIGH');
			if (label.includes('KEV')) expect(params.get('onlyKnownExploited')).toBe('true');
			if (label === 'Only with fix') expect(params.get('onlyWithFix')).toBe('true');
		} finally {
			await unmount(component);
			document.body.replaceChildren();
		}
	}
);

test.each([
	{
		query:
			'?myTeams=true&severity=HIGH,CRITICAL&onlyWithFix=true&sort=IDENTIFIER-ASC&v0sAfter=old&v0sBefore=previous',
		expected: '?myTeams=true&severity=CRITICAL%2CHIGH&onlyWithFix=true'
	},
	{ query: '?severity=LOW&onlyWithFix=true', expected: '?severity=LOW&onlyWithFix=true' },
	{ query: '?myTeams=true', expected: '?myTeams=true' },
	{ query: '', expected: '' }
])('preserves supported criteria in CVE detail links from $query', async ({ query, expected }) => {
	page.url = new URL(`https://console.example.com/vulnerabilities/cves${query}`);
	const component = renderPage();
	try {
		flushSync();
		expect(document.querySelector('tbody a')?.getAttribute('href')).toBe(
			`/vulnerabilities/CVE-2026-1234${expected}`
		);
	} finally {
		await unmount(component);
		document.body.replaceChildren();
	}
});

test('restores a filter after failed navigation and permits retry', async () => {
	vi.mocked(goto).mockRejectedValueOnce(new Error('Navigation failed'));
	const component = renderPage();
	try {
		flushSync();
		const checkbox = () =>
			document.getElementById(
				[...document.querySelectorAll('label')].find(
					(label) => label.textContent?.trim() === 'Only with fix'
				)!.htmlFor
			) as HTMLInputElement;
		checkbox().click();
		await vi.waitFor(() =>
			expect(document.body.textContent).toContain('Could not update the CVE list')
		);
		expect(checkbox().checked).toBe(false);
		vi.mocked(goto).mockResolvedValueOnce();
		checkbox().click();
		await vi.waitFor(() => expect(goto).toHaveBeenCalledTimes(2));
	} finally {
		await unmount(component);
		document.body.replaceChildren();
	}
});
