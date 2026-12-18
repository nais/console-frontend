<script lang="ts">
	import { ReadMore } from '#lib/shadcn/ui/index.js';
	import Meta from '../../Meta.svelte';
	import type { ActivityLogEntry, TimelineModes } from './types';

	let {
		data,
		mode = 'full'
	}: {
		data: ActivityLogEntry<'FeatureSettingsUpdatedActivityLogEntry'>;
		mode?: TimelineModes;
	} = $props();
	const summary = $derived(
		data.environmentName ? `${data.message} in ${data.environmentName}.` : `${data.message}.`
	);
	const updatedFields = $derived(data.featureSettingsUpdated.updatedFields);
</script>

<div>
	{summary}
	{#if mode === 'full' && updatedFields.length > 0}
		<ReadMore header="Updated fields" size="small">
			<dl class="settings-list">
				{#each updatedFields as field (field.field)}
					<dt><code>{field.field}</code></dt>
					<dd>
						{#if field.oldValue !== null && field.newValue !== null}
							<code>{field.oldValue}</code> → <code>{field.newValue}</code>
						{:else if field.newValue !== null}
							set to <code>{field.newValue}</code>
						{:else if field.oldValue !== null}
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
		link={{ ...data, activityType: 'FEATURE_SETTINGS_UPDATED' }}
	/>
</div>
