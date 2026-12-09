<script lang="ts">
	import type { PageProps } from './$types';
	import CustomRoles from './CustomRoles.svelte';

	let { data, form }: PageProps = $props();
</script>

<CustomRoles {data} {form} team={data.teamSlug} />
