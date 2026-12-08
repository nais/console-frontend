<script lang="ts">
	import { Modal } from '#lib/shadcn/ui/index.js';
	import type { Snippet } from 'svelte';

	let {
		open = $bindable(false),
		heading,
		onclose,
		children,
		footer
	}: {
		open: boolean;
		heading: string;
		onclose: () => void;
		children: Snippet;
		footer: Snippet;
	} = $props();
</script>

<Modal
	bind:open
	header={{ heading, size: 'small' }}
	class="grant-editor-panel"
	closeOnBackdropClick={false}
	{onclose}
	{footer}
>
	{#if open}
		<div class="panel-fields">
			{@render children()}
		</div>
	{/if}
</Modal>

<style>
	.panel-fields {
		display: grid;
		gap: var(--nais-space-12);
	}
	.panel-fields > :global(button) {
		justify-self: start;
	}
	:global(.grant-editor-panel.sh-modal) {
		position: fixed;
		inset: 0 0 0 auto;
		margin: 0;
		display: flex;
		flex-direction: column;
		max-width: var(--sh-modal-max-width);
		max-height: 100dvh;
		border-block: none;
		border-right: none;
		border-radius: 0;
		overflow: hidden;
	}
	:global(.grant-editor-panel .sh-modal__body) {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
	}
	@media (max-width: 767px) {
		:global(.grant-editor-panel.sh-modal) {
			max-width: none;
			border-left: none;
		}
	}
</style>
