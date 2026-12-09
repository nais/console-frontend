<script lang="ts">
	import type { PageProps } from './$types';
	import CustomRoles from './CustomRoles.svelte';

	let { data, form }: PageProps = $props();
	const UserInfo = $derived(data.UserInfo);
</script>

<CustomRoles {data} {form} caller={$UserInfo.data?.me} team={data.teamSlug} />
