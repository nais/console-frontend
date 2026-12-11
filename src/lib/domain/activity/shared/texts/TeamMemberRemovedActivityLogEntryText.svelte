<script lang="ts">
	import Meta from '../../Meta.svelte';
	import { getOptionalActivityMetaContext } from '../../activityMetaContext';

	import type { ActivityLogEntry, TimelineModes } from './types';

	let {
		data,
		mode
	}: {
		data: ActivityLogEntry<'TeamMemberRemovedActivityLogEntry'>;
		mode?: TimelineModes;
	} = $props();

	const context = getOptionalActivityMetaContext();
	const teamSlug = $derived(context?.showTeam() ? context.teamSlug() : undefined);
</script>

<div>
	{data.teamMemberRemoved.userEmail} was removed from team
	{#if teamSlug}
		<a href="/team/{teamSlug}">{teamSlug}</a>
	{/if}
	<Meta
		actor={data.actor}
		createdAt={data.createdAt}
		{mode}
		link={{
			...data,
			activityType: 'TEAM_MEMBER_REMOVED'
		}}
	/>
</div>
