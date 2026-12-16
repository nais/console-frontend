<script module lang="ts">
	export type SaveTextResult = { ok: true } | { ok: false; messages?: string[] };
</script>

<script lang="ts">
	import { Alert, Button, TextField } from '#lib/shadcn/ui/index.js';
	import { PencilIcon } from '#lib/icons/index.js';
	import { onDestroy } from 'svelte';

	interface Props {
		label: string;
		text: string;
		isMember: boolean;
		variant?: 'textfield' | 'textarea';
		editing?: boolean;
		onsave: (text: string) => Promise<SaveTextResult>;
	}

	let {
		label,
		text,
		variant = 'textarea',
		isMember,
		editing = $bindable(false),
		onsave
	}: Props = $props();

	let newText = $state('');
	let saving = $state(false);
	let saveErrors = $state<string[]>([]);
	let height: number | undefined = $state(undefined);
	let destroyed = false;
	onDestroy(() => (destroyed = true));

	function startEditing() {
		newText = text;
		saveErrors = [];
		editing = true;
	}

	async function save() {
		if (saving || !isMember) return;
		saving = true;
		saveErrors = [];
		const fallback = ['Could not save. Try again.'];
		try {
			const result = await onsave(newText);
			if (result.ok) {
				if (!destroyed) editing = false;
			} else {
				saveErrors = result.messages ?? fallback;
			}
		} catch {
			saveErrors = fallback;
		} finally {
			saving = false;
		}
	}
</script>

{#if editing}
	<div class="editor">
		<div style:height={height + 'px'}>
			{#if variant === 'textfield'}
				<TextField {label} size="small" bind:value={newText} hideLabel={true} readonly={saving} />
			{:else}
				<textarea class="edit-textarea" aria-label={label} bind:value={newText} readonly={saving}
				></textarea>
			{/if}
			<Button onclick={save} size="xsmall" disabled={!isMember} loading={saving}>Save</Button>
			<Button
				onclick={() => (editing = false)}
				size="xsmall"
				variant="secondary-neutral"
				disabled={saving}
			>
				Cancel
			</Button>
		</div>
		{#if saveErrors.length}
			<Alert variant="error" size="small">
				{#each saveErrors as message (message)}
					<p>{message}</p>
				{/each}
			</Alert>
		{/if}
	</div>
{:else if height !== undefined}
	<div bind:clientHeight={height}>
		<span class:tall={variant == 'textarea'}>{text}</span>
		{#if isMember}
			<Button
				onclick={startEditing}
				size="xsmall"
				variant="tertiary"
				icon={PencilIcon}
				aria-label="Edit {label}"
			/>
		{/if}
	</div>
{:else}
	<!--
		some weird problems when doing server side rendering. Reduce jumping by rendering with less components
	-->
	<span bind:clientHeight={height}>{text}</span>
{/if}

<style>
	div {
		display: inline-flex;
		flex-direction: row;
		align-items: center;
		gap: var(--nais-space-8);
	}

	.editor {
		flex-direction: column;
		align-items: start;
	}

	textarea {
		height: 100%;
		padding: var(--nais-space-6) var(--nais-space-10);
		border-radius: var(--radius-sm);
		border: var(--sh-border-width) solid var(--input);
		background-color: var(--background);
		color: var(--foreground);
		font: inherit;
		font-size: var(--sh-font-size-sm);
		box-sizing: border-box;
	}

	span {
		margin: 0;
	}
	span.tall {
		margin: var(--nais-space-8) 0;
	}
</style>
