<script lang="ts">
	import { ReadMore } from '#lib/shadcn/ui/index.js';
	import Meta from '../../Meta.svelte';
	import { activityLogResourceLink, resourceTypeToText } from '../../utils';
	import type { ActivityLogEntry, TimelineModes } from './types';

	let {
		data,
		mode
	}: {
		data: ActivityLogEntry<'OpenSearchUpdatedActivityLogEntry'>;
		mode?: TimelineModes;
	} = $props();
</script>

<div>
	{resourceTypeToText(data.resourceType)}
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
	{#if mode === 'full' && data.opensearchData.updatedFields.length > 0}
		<ReadMore header="Updated fields" size="small">
			<dl>
				{#each data.opensearchData.updatedFields as field (field)}
					<dt>
						<code>{field.field}</code>:
					</dt>
					<dd>
						{#if field.oldValue != null && field.newValue != null}
							<code>{field.oldValue}</code> -> <code>{field.newValue}</code>
						{:else if field.oldValue == null && field.newValue != null}
							set to <code>{field.newValue}</code>
						{:else if field.oldValue != null && field.newValue == null}
							removed (was <code>{field.oldValue}</code>)
						{:else}
							changed
						{/if}
					</dd>
				{/each}
			</dl>
		</ReadMore>
	{/if}

	<Meta
		actor={data.actor}
		createdAt={data.createdAt}
		{mode}
		link={{
			...data,
			activityType: 'OPENSEARCH_UPDATED'
		}}
	/>
</div>

<style>
	dl {
		display: grid;
		grid-template-columns: max-content auto;
		gap: 0 var(--nais-space-8);
		margin: var(--nais-space-8) 0;
	}
	code {
		font-family: 'Courier New', Courier, monospace;
		background-color: var(--background-subtle);
		padding: var(--nais-space-2) var(--nais-space-4);
		border-radius: var(--nais-radius-4);
	}
</style>
