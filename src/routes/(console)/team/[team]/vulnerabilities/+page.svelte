<script lang="ts">
	import TeamV0sWorkloads from '#lib/domain/vulnerability/TeamV0sWorkloads.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let { TeamV0sOverview, orderBy, pageSize, teamSlug, selection } = $derived(data);
</script>

<TeamV0sWorkloads store={TeamV0sOverview} {selection} {orderBy} {pageSize} team={teamSlug} />
