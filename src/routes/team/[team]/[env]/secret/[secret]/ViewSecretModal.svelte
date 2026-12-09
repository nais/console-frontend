<script lang="ts">
	import { RevealSecretValuesStore } from '$houdini';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import Textarea from '#lib/ui/Textarea.svelte';
	import { Alert, BodyShort, Button, Heading, Modal } from '#lib/shadcn/ui/index.js';
	import { PadlockLockedIcon } from '#lib/icons/index.js';
	import { onDestroy } from 'svelte';

	import type { ValueEncoding$options } from '$houdini';

	interface SecretValue {
		name: string;
		value: string;
		encoding: ValueEncoding$options;
	}

	interface Props {
		open?: boolean;
		teamSlug: string;
		environmentName: string;
		secretName: string;
		onSuccess: (values: SecretValue[]) => void;
		onClose?: () => void;
	}

	let {
		open = $bindable(false),
		teamSlug,
		environmentName,
		secretName,
		onSuccess,
		onClose
	}: Props = $props();

	let reason = $state('');
	let isSubmitting = $state(false);
	let destroyed = false;
	onDestroy(() => {
		destroyed = true;
	});

	const revealSecrets = new RevealSecretValuesStore();

	const handleSubmit = async () => {
		if (reason.length < 10) {
			return;
		}

		isSubmitting = true;

		await revealSecrets.mutate({
			input: {
				name: secretName,
				environment: environmentName,
				team: teamSlug,
				reason: reason
			}
		});

		if (destroyed) return;
		isSubmitting = false;

		if (!$revealSecrets.errors && $revealSecrets.data?.viewSecretValues?.values) {
			onSuccess($revealSecrets.data.viewSecretValues.values);
			handleClose();
		}
	};

	const handleClose = () => {
		open = false;
		reason = '';
		onClose?.();
	};

	const reasonTooShort = $derived(reason.length > 0 && reason.length < 10);
</script>

<Modal bind:open onclose={handleClose} width="medium">
	{#snippet header()}
		<div class="header">
			<PadlockLockedIcon />
			<Heading as="h2" size="medium">View secret values</Heading>
		</div>
	{/snippet}

	<div class="content">
		<Alert variant="warning" size="small">
			<BodyShort>
				You are about to view the values in the secret <strong>{secretName}</strong>. This access
				will be logged for auditing purposes.
			</BodyShort>
		</Alert>

		{#if $revealSecrets.errors}
			<div class="errors">
				<GraphErrors errors={$revealSecrets.errors} />
			</div>
		{/if}

		<div class="form">
			<Textarea
				bind:text={reason}
				label="Why do you need to view this secret?"
				description="Provide a brief justification (minimum 10 characters)"
				rows={3}
			/>
			{#if reasonTooShort}
				<p class="error-message">Justification must be at least 10 characters</p>
			{/if}
		</div>
	</div>

	{#snippet footer()}
		<Button
			variant="primary"
			onclick={handleSubmit}
			disabled={reason.length < 10 || isSubmitting}
			loading={isSubmitting}
		>
			Confirm and view secrets
		</Button>
		<Button variant="tertiary" onclick={handleClose} disabled={isSubmitting}>Cancel</Button>
	{/snippet}
</Modal>

<style>
	.header {
		display: flex;
		align-items: center;
		gap: var(--nais-space-8);
	}

	.content {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-16);
		min-width: 400px;
	}

	.errors {
		margin-top: var(--nais-space-8);
	}

	.form {
		margin-top: var(--nais-space-8);
	}

	.error-message {
		color: var(--destructive);
		font-size: var(--sh-font-size-sm);
		margin-top: var(--nais-space-4);
	}
</style>
