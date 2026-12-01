<script lang="ts">
	import VulnerabilitySummary from '#lib/domain/vulnerability/VulnerabilitySummary.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let { TenantV0sOverview } = $derived(data);

	const knownExploitedHref = resolve('/vulnerabilities/(single)/teams');
</script>

<div class="wrapper">
	<GraphErrors errors={$TenantV0sOverview?.errors} />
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
