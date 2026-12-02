import { JSDOM } from 'jsdom';
import { createRawSnippet, type ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import Layout from './+layout.svelte';

const { page, navigating } = vi.hoisted(() => ({
	page: {
		params: { cve: 'CVE-2018-14719' },
		route: { id: '/vulnerabilities/[cve]' },
		url: new URL('https://console.example.com/vulnerabilities/CVE-2018-14719?myTeams=true')
	},
	navigating: { to: null as { url: URL } | null }
}));
vi.mock('$app/state', () => ({ page, navigating }));
vi.mock('$app/paths', () => ({ resolve: (path: string) => path.replace('/(single)', '') }));
vi.mock('$app/forms', () => ({ enhance: vi.fn() }));

test.each([false, true])(
	'keeps CVE workspace context visible while pending=%s',
	async (pending) => {
		navigating.to = pending
			? { url: new URL('https://console.example.com/vulnerabilities/cves') }
			: null;
		const { body } = await render(Layout, {
			props: {
				children: createRawSnippet(() => ({ render: () => '<h2>CVE-2018-14719</h2>' }))
			} as ComponentProps<typeof Layout>
		});
		const dom = JSDOM.fragment(body);
		expect([...dom.querySelectorAll('h1')].map((heading) => heading.textContent)).toEqual([
			'Vulnerabilities'
		]);
		const breadcrumb = dom.querySelector('nav[aria-label="Breadcrumb"]')!;
		expect([...breadcrumb.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([
			'/vulnerabilities',
			'/vulnerabilities/cves?myTeams=true'
		]);
		expect(breadcrumb.textContent).toContain('CVE-2018-14719');
		expect(
			dom.querySelector('nav[aria-label="Vulnerability navigation"] [aria-current="page"]')
				?.textContent
		).toContain('CVEs');
		expect(dom.querySelectorAll('input[type="search"]')).toHaveLength(1);
		expect(dom.querySelector('input[name="myTeams"]')?.getAttribute('value')).toBe('true');
		expect(dom.querySelector('.container')?.getAttribute('aria-busy')).toBe(String(pending));
		expect(dom.querySelector('[role="status"]')).toBeNull();
	}
);
