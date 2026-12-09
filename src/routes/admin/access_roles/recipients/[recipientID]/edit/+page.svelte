<script lang="ts">
	import RecipientRoleForm from '../../../../../team/[team]/settings/access_roles/recipients/[recipientID]/edit/RecipientRoleForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

{#key `${data.recipient.id}:${data.snapshot.revision}`}
	<RecipientRoleForm {data} {form} />
{/key}
