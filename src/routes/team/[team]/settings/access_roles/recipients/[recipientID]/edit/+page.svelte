<script lang="ts">
	import RecipientRoleForm from './RecipientRoleForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

{#key `${data.recipient.id}:${data.snapshot.revision}`}
	<RecipientRoleForm {data} {form} />
{/key}
