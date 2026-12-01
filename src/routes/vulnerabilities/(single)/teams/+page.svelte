<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import TeamVulnerabilityList from '#lib/domain/vulnerability/TeamVulnerabilityList.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { forwardPageUrl } from '#lib/utils/searchparams.js';
	import { BodyLong, Heading, Loader } from '#lib/shadcn/ui/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const store = $derived(data.TenantV0sTeams);
	const teams = $derived($store?.data?.teams);

	function loadPage(direction: 'next' | 'previous') {
		if (!teams) return;
		const { endCursor } = teams.pageInfo;
		if (direction === 'next' && !endCursor) return;
		return goto(
			forwardPageUrl(page.url, 'v0sTeamsAfter', direction === 'next' ? endCursor : null),
			{ noScroll: true }
		);
	}
</script>

<div class="wrapper">
	<GraphErrors errors={$store?.errors} />
	<div>
		<Heading as="h2" spacing>Team Security Posture</Heading>
		<BodyLong
			>Teams with workloads, listed alphabetically with scan coverage, known exploited
			vulnerabilities and unique vulnerabilities by severity. Missing scan data is not counted as
			zero vulnerabilities.</BodyLong
		>
	</div>

	{#if $store?.fetching && !$store.data}
		<div class="loading-centered" role="status" aria-label="Loading">
			<Loader size="3xlarge" />
		</div>
	{:else if teams && !$store?.errors?.length && teams.pageInfo.totalCount > 0}
		<TeamVulnerabilityList {teams} fetching={$store?.fetching} {loadPage} />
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
