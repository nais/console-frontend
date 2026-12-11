<script lang="ts">
	import Meta from '../../Meta.svelte';
	import { getOptionalActivityMetaContext } from '../../activityMetaContext';

	import type { ActivityLogEntry, TimelineModes } from './types';

	let {
		data,
		mode
	}: {
		data: ActivityLogEntry<'TeamMemberSetRoleActivityLogEntry'>;
		mode?: TimelineModes;
	} = $props();

	const context = getOptionalActivityMetaContext();
	const teamSlug = $derived(context?.showTeam() ? context.teamSlug() : undefined);
</script>

<div>
	{data.teamMemberSetRole.userEmail} was set to
	<strong>{data.teamMemberSetRole.role.toLocaleLowerCase()}</strong>
	{#if teamSlug}
		in team <a href="/team/{teamSlug}">{teamSlug}</a>
	{/if}
	<Meta
		actor={data.actor}
		createdAt={data.createdAt}
		{mode}
		link={{
			...data,
			activityType: 'TEAM_MEMBER_SET_ROLE'
		}}
	/>
</div>
