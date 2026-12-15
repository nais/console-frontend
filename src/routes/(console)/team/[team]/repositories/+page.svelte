<script lang="ts">
	import { page } from '$app/state';
	import type { PageProps } from './$types';
	import TeamRepositories from './TeamRepositories.svelte';

	let { data }: PageProps = $props();
	let filter = $state(page.url.searchParams.get('filter') ?? '');
	let filtersOpen = $state(false);
</script>

{#key data.teamSlug}
	<TeamRepositories {data} bind:filter bind:filtersOpen />
{/key}
