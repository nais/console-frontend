<script lang="ts">
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { Alert, BodyShort, Button, Heading } from '#lib/shadcn/ui/index.js';
	import RoleAssignmentEditor from '../../RoleAssignmentEditor.svelte';
	import { assignmentCondition } from '../../assignment';
	import { grantPath } from '../../teamGrant';
	import { editedExpiry } from '../../grantTerms';
	import type { PageProps } from './$types';

	let { data, form }: Pick<PageProps, 'data' | 'form'> = $props();
	let assignment = $state(untrack(() => structuredClone(form?.assignment ?? data.assignment)));
	const condition = $derived(assignmentCondition(assignment));
	const expiry = $derived(editedExpiry(assignment, data.original));
	let submitting = $state(false);
	const uid = $props.id();
	const back = $derived(grantPath(data.teamSlug, data.original.id));
	const recipient = $derived(
		data.recipient.__typename === 'User'
			? data.recipient.email
			: `${data.recipient.name} (service account)`
	);
</script>

<form
	method="POST"
	class="edit-grant"
	use:enhance={() => {
		submitting = true;
		return async ({ update }) => {
			try {
				await update();
			} finally {
				submitting = false;
			}
		};
	}}
>
	{#if form?.message}<Alert variant="error">{form.message}</Alert>{/if}
	<input type="hidden" name="revision" value={data.revision} />
	<section aria-labelledby={`${uid}-terms`}>
		<Heading as="h2" size="small" id={`${uid}-terms`} spacing>Assignment terms</Heading>
		<BodyShort spacing>
			Assigned to: {recipient}. Only the assignment terms can be changed here.
		</BodyShort>
		<RoleAssignmentEditor
			bind:assignment
			role={data.role}
			index={0}
			environments={data.environments}
			{condition}
			{expiry}
			defaultOpen
			disabled={submitting || !!form?.stale}
		/>
	</section>
	<div class="actions">
		{#if form?.stale}
			<Button as="a" href={`${back}/edit`} data-sveltekit-reload>Reload assignment</Button>
		{:else}
			<Button
				type="submit"
				disabled={!!(condition.error || expiry.error) || submitting}
				loading={submitting}
			>
				Save changes
			</Button>
		{/if}
		<Button as="a" href={back} variant="tertiary">Cancel</Button>
	</div>
</form>

<style>
	.edit-grant {
		display: grid;
		gap: var(--nais-space-24);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--nais-space-8);
	}
</style>
