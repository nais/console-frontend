<script lang="ts">
	import { membershipTypeLabels } from '#lib/domain/team/membershipType.js';
	import Meta from '../../Meta.svelte';

	import type { ActivityLogEntry, TimelineModes } from './types';

	let {
		data,
		mode
	}: {
		data: ActivityLogEntry<'TeamMemberAddedActivityLogEntry'>;
		mode?: TimelineModes;
	} = $props();
</script>

<div>
	{data.teamMemberAdded.userEmail} added to team as
	<strong>{membershipTypeLabels[data.teamMemberAdded.membershipType]}</strong>
	<Meta
		actor={data.actor}
		createdAt={data.createdAt}
		{mode}
		link={{
			...data,
			activityType: 'TEAM_MEMBER_ADDED'
		}}
	/>
</div>
