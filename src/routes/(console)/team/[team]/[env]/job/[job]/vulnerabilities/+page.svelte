<script lang="ts">
	import WorkloadFindings from '#lib/domain/vulnerability/WorkloadFindings.svelte';
	import { Heading } from '#lib/shadcn/ui/index.js';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const viewerIsMember = $derived(data.viewerIsMember);
</script>

<Heading as="h2" size="medium" spacing>Vulnerabilities</Heading>

{#key data.WorkloadFindings}
	<WorkloadFindings
		store={data.WorkloadFindings}
		initialShowSuppressed={data.showSuppressed}
		team={page.params.team ?? ''}
		environment={page.params.env ?? ''}
		workload={page.params.job ?? ''}
		authorized={viewerIsMember}
	/>
{/key}
