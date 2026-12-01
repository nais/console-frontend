<script lang="ts">
	import { page } from '$app/state';
	import V0sCveDetails from '#lib/domain/vulnerability/V0sCveDetails.svelte';
	import { v0sCveCursorParams, v0sCveHref } from '#lib/domain/vulnerability/v0sCve.js';
	import { Button } from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';

	import type { PageProps } from './$types';

	const { data }: PageProps = $props();
	const store = $derived(data.GlobalV0sCve);
</script>

<GraphErrors errors={$store?.errors} />
{#if $store?.data && !$store.errors?.length}
	{#key data.identifier}
		<V0sCveDetails
			advisory={$store.data.vulnerability}
			findings={$store.data.vulnerabilityFindings}
			identifier={data.identifier}
			environments={$store.data.environments.nodes.map(({ name }) => name)}
		/>
	{/key}
{:else if $store?.errors?.length && v0sCveCursorParams.some( (param) => page.url.searchParams.has(param) )}
	<Button variant="secondary" size="small" href={v0sCveHref(page.url, null)}>First page</Button>
{/if}
