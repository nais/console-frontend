<script lang="ts">
	import { page } from '$app/state';
	import V0sCveDetails from '#lib/domain/vulnerability/V0sCveDetails.svelte';
	import { v0sCveCursorParams, v0sCveHref } from '#lib/domain/vulnerability/v0sCve.js';
	import { Button } from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import LegacyTeamCvePage from './LegacyTeamCvePage.svelte';
	import type { PageProps } from './$types';

	const { data }: PageProps = $props();
	const store = $derived(data.v0s ? data.TeamV0sCve : undefined);
</script>

{#if data.v0s}
	<GraphErrors errors={$store?.errors} />
	{#if $store?.data && !$store.errors?.length}
		{#key page.url.href}
			<V0sCveDetails
				advisory={$store.data.vulnerability}
				findings={$store.data.team.vulnerabilityFindings}
				identifier={data.identifier}
				team={data.teamSlug}
				viewerIsMember={$store.data.team.viewerIsMember}
			/>
		{/key}
	{:else if $store?.errors?.length && v0sCveCursorParams.some( (param) => page.url.searchParams.has(param) )}
		<Button variant="secondary" size="small" href={v0sCveHref(page.url, null)}>First page</Button>
	{/if}
{:else}
	<LegacyTeamCvePage {data} />
{/if}
