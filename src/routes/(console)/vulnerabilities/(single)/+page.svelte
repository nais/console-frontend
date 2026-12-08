<script lang="ts">
	import VulnerabilitySummary from '#lib/domain/vulnerability/VulnerabilitySummary.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Loader, Skeleton } from '#lib/shadcn/ui/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let { TenantV0sOverview } = $derived(data);

	const knownExploitedHref = $derived(
		`${resolve('/(console)/vulnerabilities/(single)/teams')}${page.url.searchParams.get('myTeams') === 'true' ? '?myTeams=true' : ''}`
	);
</script>

<div class="wrapper" aria-busy={$TenantV0sOverview?.fetching ?? false}>
	<GraphErrors errors={$TenantV0sOverview?.errors} />
	{#if $TenantV0sOverview?.fetching && !$TenantV0sOverview.errors?.length}
		<div role="status" aria-label="Loading vulnerability overview">
			{#if $TenantV0sOverview.data}
				<Loader size="medium" />
			{:else}
				<div class="layout-two-column">
					<Skeleton height="var(--nais-space-64)" />
					<Skeleton height="var(--nais-space-64)" />
				</div>
			{/if}
		</div>
	{/if}
	{#if $TenantV0sOverview?.data && !$TenantV0sOverview.errors?.length}
		<VulnerabilitySummary
			v0sSummary={$TenantV0sOverview.data.vulnerabilityFindings.summary}
			{knownExploitedHref}
		/>
	{/if}
</div>

<style>
	.wrapper {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-24);
	}
</style>
