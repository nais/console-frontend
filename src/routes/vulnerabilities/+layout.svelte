<script lang="ts">
	import { resolve } from '$app/paths';
	import { navigating, page } from '$app/state';
	import CveSearch from '#lib/domain/vulnerability/CveSearch.svelte';
	import { Heading, Loader, NavTabs } from '#lib/shadcn/ui/index.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const myTeams = $derived(page.url.searchParams.get('myTeams') === 'true');
	const cveListHref = $derived(
		`${resolve('/vulnerabilities/(single)/cves')}${myTeams ? '?myTeams=true' : ''}`
	);
	const tabs = $derived([
		{
			value: '/vulnerabilities/(single)',
			label: 'Overview',
			href: resolve('/vulnerabilities/(single)')
		},
		{
			value: '/vulnerabilities/(single)/teams',
			label: 'Teams',
			href: resolve('/vulnerabilities/(single)/teams')
		},
		{
			value: '/vulnerabilities/(single)/cves',
			label: 'CVEs',
			href: cveListHref
		}
	]);
	const activeTab = $derived(
		page.params.cve ? '/vulnerabilities/(single)/cves' : (page.route.id ?? '')
	);
	const pending = $derived(navigating.to?.url.pathname.startsWith('/vulnerabilities') ?? false);
</script>

<div class="page">
	<div class="container" aria-busy={pending}>
		<header class="workspace-header layout-two-column">
			<div>
				<Heading as="h1">Vulnerabilities</Heading>
				<p>CVEs, known exploited vulnerabilities, and SBOM coverage across teams and workloads.</p>
			</div>
			<div class="cve-search-wrap"><CveSearch {myTeams} /></div>
		</header>
		<NavTabs items={tabs} activeValue={activeTab} ariaLabel="Vulnerability navigation">
			{#if page.params.cve}
				<nav aria-label="Breadcrumb" class="breadcrumbs">
					<a href={resolve('/vulnerabilities/(single)')}>Vulnerabilities</a>
					<span aria-hidden="true">/</span>
					<a href={cveListHref}>CVEs</a>
					<span aria-hidden="true">/</span>
					<span aria-current="page">{page.params.cve}</span>
				</nav>
			{/if}
			{#if pending}
				<div role="status" aria-label="Loading vulnerabilities"><Loader size="medium" /></div>
			{/if}
			{@render children()}
		</NavTabs>
	</div>
</div>

<style>
	.page {
		width: 100%;
	}

	.container {
		min-width: 0;
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-20);
		margin-top: var(--spacing-layout);
	}

	.workspace-header {
		align-items: end;
	}

	.workspace-header p {
		margin-block: var(--nais-space-4) 0;
		font-size: var(--sh-font-size-sm);
	}

	.cve-search-wrap {
		min-width: 0;
		max-width: 100%;
	}

	.breadcrumbs {
		display: flex;
		flex-wrap: wrap;
		gap: var(--nais-space-8);
		font-size: var(--sh-font-size-sm);
	}
</style>
