<script lang="ts">
	import { membershipTypeLabels } from '#lib/domain/team/membershipType.js';
	import Meta from '../../Meta.svelte';

	import type { ActivityLogEntry, TimelineModes } from './types';

	let {
		data,
		mode
	}: {
		data: ActivityLogEntry<'TeamMembershipTypeChangedActivityLogEntry'>;
		mode?: TimelineModes;
	} = $props();
</script>

<div>
	Changed membership type for {data.teamMembershipTypeChanged.userEmail} to
	<strong>{membershipTypeLabels[data.teamMembershipTypeChanged.membershipType]}</strong>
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
