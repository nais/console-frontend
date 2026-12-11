<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import IconLabel from '#lib/ui/IconLabel.svelte';
	import ListItem from '#lib/ui/ListItem.svelte';
	import { PersonGroupIcon } from '#lib/icons/index.js';

	const {
		team
		// badge
	}: {
		team: { slug: string; purpose: string };
		// badge?: BadgeProps;
	} = $props();
</script>

<ListItem href="{consoleBase}/team/{team.slug}">
	<IconLabel
		label={team.slug}
		icon={PersonGroupIcon}
		description={team.purpose}
		size="large"
		as="h3"
	/>
</ListItem>
