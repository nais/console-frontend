<script lang="ts">
	import IconLabel from '#lib/ui/IconLabel.svelte';
	import ListItem from '#lib/ui/ListItem.svelte';
	import Time from '#lib/ui/Time.svelte';
	import { Detail } from '#lib/shadcn/ui/index.js';
	import { RobotIcon } from '#lib/icons/index.js';

	const {
		serviceAccount,
		href
	}: {
		serviceAccount: {
			id: string;
			name: string;
			description: string;
			createdAt: Date;
			lastUsedAt: Date | null;
		};
		href?: string;
	} = $props();
</script>

<ListItem {href}>
	<IconLabel
		as="h4"
		size="large"
		label={serviceAccount.name}
		icon={RobotIcon}
		description={serviceAccount.description}
	/>

	<div class="right">
		{#if serviceAccount.lastUsedAt}
			<Detail>
				Last used <Time time={serviceAccount.lastUsedAt} distance nativeTooltip />
			</Detail>
		{:else}
			<Detail>Never used</Detail>
		{/if}
		<Detail>
			Created <Time time={serviceAccount.createdAt} distance nativeTooltip />
		</Detail>
	</div>
</ListItem>

<style>
	.right {
		display: flex;
		flex-direction: column;
		align-items: end;
		gap: var(--nais-space-2);
	}

	@media (max-width: 767px) {
		.right {
			align-items: flex-end;
		}
	}
</style>
