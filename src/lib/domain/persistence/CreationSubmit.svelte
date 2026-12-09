<script lang="ts">
	import { Button, ErrorMessage } from '#lib/shadcn/ui/index.js';
	import ButtonWithDisabledReason from '#lib/ui/ButtonWithDisabledReason.svelte';
	import type { Snippet } from 'svelte';
	import type { createAccessCheck } from './creationAccess.svelte.js';

	let {
		access,
		children,
		form,
		size,
		disabled = false,
		loading = false
	}: {
		access: ReturnType<typeof createAccessCheck>;
		children: Snippet;
		form?: string;
		size?: 'small';
		disabled?: boolean;
		loading?: boolean;
	} = $props();
</script>

<div>
	<ButtonWithDisabledReason
		type="submit"
		{form}
		{size}
		disabled={disabled || !access.allowed}
		{loading}
		reason={access.hint}
		aria-busy={access.loading || loading || undefined}
	>
		{@render children()}
	</ButtonWithDisabledReason>
	<span class="sr-only" role="status">{access.hint ?? ''}</span>
</div>

{#if access.error}
	<div><ErrorMessage role="alert">{access.error}</ErrorMessage></div>
	<Button type="button" variant="secondary" onclick={access.retry}>Retry access check</Button>
{/if}
