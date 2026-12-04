<script lang="ts">
	import FieldChanges from '../../FieldChanges.svelte';
	import Meta from '../../Meta.svelte';
	import { activityLogResourceLink } from '../../utils';
	import type { ActivityLogEntry, TimelineModes } from './types';

	let {
		data,
		mode
	}: {
		data: ActivityLogEntry<'JobUpdatedActivityLogEntry'>;
		mode?: TimelineModes;
	} = $props();
</script>

<div>
	Job
	{#if data.environmentName}
		<a
			href={activityLogResourceLink(
				data.environmentName,
				data.resourceType,
				data.resourceName,
				data.teamSlug
			)}
		>
			{data.resourceName}
		</a>
	{:else}
		{data.resourceName}
	{/if}
	updated
	{#if data.environmentName}
		in {data.environmentName}
	{/if}.
	{#if mode === 'full' && data.jobUpdated.changedFields.length > 0}
		<FieldChanges fields={data.jobUpdated.changedFields} />
	{/if}

	<Meta
		actor={data.actor}
		createdAt={data.createdAt}
		{mode}
		link={{
			...data,
			activityType: 'JOB_UPDATED'
		}}
	/>
</div>
