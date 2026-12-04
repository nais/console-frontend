<script lang="ts">
	import FieldChanges from '../../FieldChanges.svelte';
	import Meta from '../../Meta.svelte';
	import { activityLogResourceLink } from '../../utils';
	import type { ActivityLogEntry, TimelineModes } from './types';

	let {
		data,
		mode
	}: {
		data: ActivityLogEntry<'ApplicationUpdatedActivityLogEntry'>;
		mode?: TimelineModes;
	} = $props();
</script>

<div>
	Application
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
	{#if mode === 'full' && data.applicationUpdated.changedFields.length > 0}
		<FieldChanges fields={data.applicationUpdated.changedFields} />
	{/if}

	<Meta
		actor={data.actor}
		createdAt={data.createdAt}
		{mode}
		link={{
			...data,
			activityType: 'APPLICATION_UPDATED'
		}}
	/>
</div>
