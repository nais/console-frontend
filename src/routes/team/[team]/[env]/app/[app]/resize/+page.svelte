<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { applyAction, enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import ApplicationScalingStatus from '#lib/domain/workload/ApplicationScalingStatus.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { isPossiblyInModal } from '#lib/ui/PageModal.svelte';
	import {
		Alert,
		BodyLong,
		Button,
		ErrorMessage,
		ShSpinner,
		TextField
	} from '#lib/shadcn/ui/index.js';
	import { tick } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const { ResizeApplicationData } = $derived(data);
	const scaling = $derived(
		$ResizeApplicationData.data?.team?.environment?.application?.resources?.scaling ?? null
	);

	const form = $derived(page.form);

	let min = $derived(form?.min ?? scaling?.minInstances ?? 0);
	let max = $derived(form?.max ?? scaling?.maxInstances ?? 0);

	let success = $state(false);
	let successMessage = $state('');
	let closeButtonEl: HTMLButtonElement | undefined = $state();

	const close = async () => {
		await goto(
			consoleBase + `/team/${page.params.team}/${page.params.env}/app/${page.params.app}`,
			{
				replaceState: isPossiblyInModal(),
				invalidateAll: true
			}
		);
	};
</script>

{#if success}
	<div class="wrapper" role="status" aria-live="polite" aria-atomic="true">
		<Alert variant="success" size="small">{successMessage}</Alert>
		<Button variant="tertiary" size="small" onclick={close} bind:ref={closeButtonEl}>Close</Button>
	</div>
{:else if scaling}
	<form
		method="POST"
		action="{consoleBase}/team/{page.params.team}/{page.params.env}/app/{page.params.app}/resize"
		use:enhance={() => {
			return async ({ result }) => {
				if (result.type === 'redirect') {
					successMessage = `Successfully resized application to ${min} - ${max} replicas.`;
					success = true;
					await tick();
					closeButtonEl?.focus();
				} else if (result.type === 'failure') {
					await applyAction(result);
				}
			};
		}}
	>
		<BodyLong style="margin-bottom: var(--nais-space-16);">
			Set the number of replicas for <strong>{page.params.app}</strong> in
			<strong>{page.params.env}</strong>.
		</BodyLong>

		<ApplicationScalingStatus {scaling} />

		<TextField
			size="small"
			label="Minimum replicas{scaling ? ` (${scaling.minInstances})` : ''}"
			name="min"
			type="number"
			min={0}
			step={1}
			required
			bind:value={min}
		/>

		<TextField
			size="small"
			label="Maximum replicas{scaling ? ` (${scaling.maxInstances})` : ''}"
			name="max"
			type="number"
			min={0}
			step={1}
			required
			bind:value={max}
		/>

		{#if form?.error}
			<ErrorMessage>{form.error}</ErrorMessage>
		{/if}

		<div class="button-row">
			<Button type="submit" size="small">Resize application</Button>
			<Button variant="tertiary" size="small" type="button" onclick={close}>Cancel</Button>
		</div>
	</form>
{:else if $ResizeApplicationData.fetching}
	<div role="status" aria-label="Loading scaling settings"><ShSpinner size="sm" /></div>
{:else}
	<GraphErrors errors={$ResizeApplicationData.errors} />
	{#if !$ResizeApplicationData.errors?.length}
		<Alert variant="warning" size="small">Scaling settings are unavailable.</Alert>
	{/if}
{/if}

<style>
	.wrapper {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-8);
		width: min(100%, var(--sh-modal-small-max-width));
		align-items: flex-start;
	}

	form {
		width: min(100%, var(--sh-modal-medium-max-width));
	}

	form :global(:is(.sh-form-field, .sh-select-field)) {
		max-width: 400px;
	}

	form :global(> *) {
		margin-bottom: var(--nais-space-16);
	}

	.button-row {
		display: flex;
		gap: var(--nais-space-8);
		align-items: center;
	}
</style>
