<script lang="ts">
	import { Button, Tooltip, type ButtonProps } from '#lib/shadcn/ui/index.js';

	let { reason, disabled, onclick, ...props }: ButtonProps & { reason?: string } = $props();
</script>

{#if reason}
	<Tooltip content={reason}>
		<Button {...props} disabled />
	</Tooltip>
{:else}
	<Button {...props} {disabled} onclick={disabled ? undefined : onclick} />
{/if}
