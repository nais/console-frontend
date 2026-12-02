<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import TeamVulnerabilityList from '#lib/domain/vulnerability/TeamVulnerabilityList.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { forwardPageUrl } from '#lib/utils/searchparams.js';
	import { v0sTeamOrder, v0sTeamSortUrl } from '#lib/domain/vulnerability/v0sTeamOrder.js';
	import { Alert, BodyLong, Button, Heading, Loader } from '#lib/shadcn/ui/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const store = $derived(data.TenantV0sTeams);
	const teams = $derived($store?.data?.teams);
	const orderBy = $derived(v0sTeamOrder(page.url));
	let pending = $state(false);
	let failed = $state(false);

	async function navigate(url: URL) {
		if (pending) return;
		pending = true;
		failed = false;
		try {
			await goto(url, { noScroll: true, keepFocus: true });
		} catch {
			failed = true;
		} finally {
			pending = false;
		}
	}
	function loadPage(direction: 'next' | 'previous') {
		if (!teams) return;
		const { endCursor } = teams.pageInfo;
		if (direction === 'next' && !endCursor) return;
		return navigate(
			forwardPageUrl(page.url, 'v0sTeamsAfter', direction === 'next' ? endCursor : null)
		);
	}

	function sort(field: string) {
		return navigate(v0sTeamSortUrl(page.url, field));
	}

	function firstPage() {
		const url = new URL(page.url);
		url.searchParams.delete('v0sTeamsAfter');
		return navigate(url);
	}
</script>

<div class="wrapper" aria-busy={pending || $store?.fetching}>
	<GraphErrors errors={$store?.errors} />
	{#if failed}<Alert variant="error">Could not update the team list. Try again.</Alert>{/if}
	{#if $store?.errors?.length && page.url.searchParams.has('v0sTeamsAfter')}
		<div>
			<Button variant="secondary" size="small" disabled={pending} onclick={firstPage}
				>First page</Button
			>
		</div>
	{/if}
	<div>
		<Heading as="h2" spacing>Team Security Posture</Heading>
		<BodyLong
			>Teams with workloads, scan coverage, known exploited vulnerabilities and unique
			vulnerabilities by severity. Sort by team name or known exploited vulnerabilities. Missing
			scan data is not counted as zero vulnerabilities.</BodyLong
		>
	</div>
	{#if pending}
		<div role="status" aria-label="Updating team list"><Loader size="medium" /></div>
	{/if}

	{#if $store?.fetching && !$store.data}
		<div class="loading-centered" role="status" aria-label="Loading">
			<Loader size="3xlarge" />
		</div>
	{:else if teams && !$store?.errors?.length && teams.pageInfo.totalCount > 0}
		<TeamVulnerabilityList
			{teams}
			{orderBy}
			fetching={pending || $store?.fetching}
			{loadPage}
			onsortchange={sort}
		/>
	{:else if !$store?.errors?.length}
		<BodyLong>No teams found.</BodyLong>
	{/if}
</div>

<style>
	.wrapper {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-layout);
		margin-top: var(--spacing-layout);
	}
</style>
