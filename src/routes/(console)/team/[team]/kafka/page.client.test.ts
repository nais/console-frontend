import { goto } from '$app/navigation';
import { flushSync, mount, unmount, type ComponentProps } from 'svelte';
import { readable } from 'svelte/store';
import KafkaPage from './+page.svelte';

const setPageUrl = vi.hoisted(() => vi.fn<(url: URL) => void>());
vi.mock('$app/state', async () => {
	const { fromStore, writable } = await import('svelte/store');
	const url = writable(new URL('https://console.example.com/team/example/kafka'));
	const currentUrl = fromStore(url);
	setPageUrl.mockImplementation(url.set);
	return {
		page: {
			get url() {
				return currentUrl.current;
			}
		}
	};
});
vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$houdini', () => import('$houdini/graphql/enums'));

beforeEach(() => {
	vi.stubGlobal('matchMedia', () => ({
		matches: true,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn()
	}));
});

afterEach(() => vi.unstubAllGlobals());

function renderPage(search: string, totalCount: number) {
	setPageUrl(new URL(search, 'https://console.example.com/team/example/kafka'));
	vi.mocked(goto).mockClear();
	const component = mount(KafkaPage, {
		target: document.body,
		props: {
			params: { team: 'example' },
			data: {
				KafkaTopics: readable({
					data: {
						team: {
							kafkaTopics: {
								edges: [],
								pageInfo: {
									totalCount,
									pageStart: 26,
									pageEnd: 50,
									startCursor: 'previous',
									endCursor: 'next',
									hasPreviousPage: totalCount > 0,
									hasNextPage: totalCount > 50
								}
							}
						}
					},
					errors: null
				})
			} as unknown as ComponentProps<typeof KafkaPage>['data']
		}
	});
	flushSync();
	return component;
}

function requestedParams() {
	return new URLSearchParams(String(vi.mocked(goto).mock.lastCall?.[0]));
}

test('restores the search from the URL and preserves it when paging', async () => {
	const component = renderPage('?filter=payment&after=old&environments=dev', 75);
	try {
		const input = document.querySelector<HTMLInputElement>('form[role="search"] input')!;
		expect(input.value).toBe('payment');

		document.querySelector<HTMLButtonElement>('[aria-label="Next page"]')!.click();
		expect(Object.fromEntries(requestedParams())).toEqual({
			filter: 'payment',
			environments: 'dev',
			after: 'next'
		});

		setPageUrl(new URL('?filter=invoices', 'https://console.example.com/team/example/kafka'));
		flushSync();
		expect(input.value).toBe('invoices');
	} finally {
		await unmount(component);
	}
});

test('resets the cursor on submit or clear without dropping other filters', async () => {
	const filters = { environments: 'dev', pools: 'pool-a', labels: 'owner:team', sort: 'NAME-DESC' };
	const params = new URLSearchParams({ ...filters, before: 'old', filter: 'payment' });
	const component = renderPage(`?${params}`, 0);
	try {
		expect(document.body.textContent).toContain('No Kafka topics match your filters.');

		const input = document.querySelector<HTMLInputElement>('form[role="search"] input')!;
		input.value = 'invoices';
		input.dispatchEvent(new Event('input', { bubbles: true }));
		input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
		expect(Object.fromEntries(requestedParams())).toEqual({ ...filters, filter: 'invoices' });

		document.querySelector<HTMLButtonElement>('[aria-label="Clear search"]')!.click();
		expect(Object.fromEntries(requestedParams())).toEqual(filters);

		[...document.querySelectorAll('button')]
			.find((button) => button.textContent?.trim() === 'Clear filters')!
			.click();
		expect(Object.fromEntries(requestedParams())).toEqual({ sort: 'NAME-DESC' });
	} finally {
		await unmount(component);
	}
});
