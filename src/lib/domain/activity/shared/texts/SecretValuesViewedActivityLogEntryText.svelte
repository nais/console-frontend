<script lang="ts">
	import { BodyShort } from '#lib/shadcn/ui/index.js';
	import Meta from '../../Meta.svelte';

	import { activityLogResourceLink } from '../../utils';
	import type { ActivityLogEntry, TimelineModes } from './types';

	let {
		data,
		mode
	}: {
		data: ActivityLogEntry<'SecretValuesViewedActivityLogEntry'>;
		mode?: TimelineModes;
	} = $props();
</script>

<div>
	Viewed secret values for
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
	{#if data.secretValuesViewed?.reason}
		<BodyShort size="small"><em>Reason: {data.secretValuesViewed.reason}</em></BodyShort>
	{/if}

	<Meta
		actor={data.actor}
		createdAt={data.createdAt}
		{mode}
		link={{
			...data,
			activityType: 'SECRET_VALUES_VIEWED'
		}}
	/>
</div>
