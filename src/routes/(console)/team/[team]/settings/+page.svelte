<script lang="ts">
	import type { PageProps } from './$types';
	import TeamSettings from './TeamSettings.svelte';

	let { data }: PageProps = $props();
</script>

{#key data.teamSlug}
	<TeamSettings {data} />
{/key}
