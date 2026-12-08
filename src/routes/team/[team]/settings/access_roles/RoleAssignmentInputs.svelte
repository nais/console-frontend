<script lang="ts">
	import { assignmentField, type RoleAssignment } from './assignment';

	let { assignment, index }: { assignment: RoleAssignment; index: number } = $props();
</script>

<input type="hidden" name="roleID" value={assignment.roleID} />
<input
	type="hidden"
	name={assignmentField(index, 'conditionMode')}
	value={assignment.conditionMode}
/>
{#if assignment.conditionMode === 'guided'}
	{#each assignment.environments as environment (environment)}
		<input type="hidden" name={assignmentField(index, 'environments')} value={environment} />
	{/each}
	{#each assignment.labels as label, labelIndex (labelIndex)}
		<input type="hidden" name={assignmentField(index, 'labelKey')} value={label.key} />
		<input type="hidden" name={assignmentField(index, 'labelValue')} value={label.value} />
	{/each}
{:else if assignment.conditionMode === 'advanced'}
	<input
		type="hidden"
		name={assignmentField(index, 'advancedCondition')}
		value={assignment.advancedCondition}
	/>
{/if}
<input type="hidden" name={assignmentField(index, 'expiryMode')} value={assignment.expiryMode} />
{#if assignment.expiryMode === 'at'}
	<input type="hidden" name={assignmentField(index, 'timeZone')} value={assignment.timeZone} />
	<input
		type="hidden"
		name={assignmentField(index, 'localExpiry')}
		value={assignment.localExpiry}
	/>
{/if}
