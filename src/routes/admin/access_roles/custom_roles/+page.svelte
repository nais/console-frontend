<script lang="ts">
	import CustomRoles from '../../../team/[team]/settings/access_roles/custom_roles/CustomRoles.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<CustomRoles {data} {form} />
