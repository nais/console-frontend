<script lang="ts">
	import EditGrantForm from './EditGrantForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

{#key `${data.original.id}:${data.revision}`}
	{#key form}
		<EditGrantForm {data} {form} />
	{/key}
{/key}
