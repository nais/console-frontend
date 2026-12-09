<script lang="ts">
	import { PlusIcon, TrashIcon } from '#lib/icons/index.js';
	import {
		BodyShort,
		Button,
		Checkbox,
		CheckboxGroup,
		ErrorMessage,
		Heading,
		ReadMore,
		Select,
		TextField
	} from '#lib/shadcn/ui/index.js';
	import { browserTimeZone } from '#lib/utils/localDateTime.js';
	import {
		assignmentField,
		type assignmentCondition,
		type assignmentExpiry,
		type RoleAssignment
	} from './assignment';
	import { guidedCondition } from './conditions';
	import CelConditionEditor from './CelConditionEditor.svelte';

	let {
		assignment = $bindable(),
		role,
		index,
		environments,
		tenant = false,
		condition,
		expiry,
		defaultOpen = false,
		fieldsOnly = false,
		disabled
	}: {
		assignment: RoleAssignment;
		role: { name: string; description?: string };
		index: number;
		environments: readonly string[];
		tenant?: boolean;
		condition: ReturnType<typeof assignmentCondition>;
		expiry: ReturnType<typeof assignmentExpiry>;
		defaultOpen?: boolean;
		fieldsOnly?: boolean;
		disabled: boolean;
	} = $props();

	const uid = $props.id();
	const expiryLabel = $derived(
		expiry.expiresAt
			? new Intl.DateTimeFormat('en-GB', {
					timeZone: assignment.timeZone,
					year: 'numeric',
					month: 'short',
					day: 'numeric',
					hour: '2-digit',
					minute: '2-digit',
					timeZoneName: 'shortOffset'
				}).format(expiry.expiresAt)
			: null
	);

	function changeConditionMode(mode: string) {
		if (mode !== 'none' && mode !== 'guided' && mode !== 'advanced') return;
		if (
			mode === 'advanced' &&
			assignment.conditionMode === 'guided' &&
			!assignment.advancedCondition
		) {
			assignment.advancedCondition =
				guidedCondition(assignment.environments, assignment.labels).condition ?? '';
		}
		assignment.conditionMode = mode;
	}
</script>

{#snippet fields()}
	<div class="assignment-fields">
		<Select
			label="Where it applies"
			name={assignmentField(index, 'conditionMode')}
			value={assignment.conditionMode}
			onchange={(event) => changeConditionMode(event.currentTarget.value)}
			{disabled}
		>
			<option value="none">No restrictions</option>
			<option value="guided">Environments and labels</option>
			<option value="advanced">Advanced CEL condition</option>
		</Select>
		{#if assignment.conditionMode === 'guided'}
			{#if environments.length}
				<CheckboxGroup
					legend="Environments"
					description="Leave all unchecked to match any environment."
					bind:value={assignment.environments}
					{disabled}
				>
					{#each environments as environment (environment)}
						<Checkbox name={assignmentField(index, 'environments')} value={environment}>
							{environment}
						</Checkbox>
					{/each}
				</CheckboxGroup>
			{/if}
			{#each assignment.labels as label, labelIndex (label)}
				<div class="label-row">
					<TextField
						label={`Label key ${labelIndex + 1}`}
						name={assignmentField(index, 'labelKey')}
						bind:value={label.key}
						{disabled}
					/>
					<TextField
						label={`Label value ${labelIndex + 1}`}
						name={assignmentField(index, 'labelValue')}
						bind:value={label.value}
						{disabled}
					/>
					<Button
						type="button"
						variant="tertiary"
						icon={TrashIcon}
						ariaLabel={`Remove label match ${labelIndex + 1}`}
						{disabled}
						onclick={() => assignment.labels.splice(labelIndex, 1)}
					/>
				</div>
			{/each}
			<Button
				type="button"
				variant="secondary"
				icon={PlusIcon}
				{disabled}
				onclick={() => assignment.labels.push({ key: '', value: '' })}
			>
				Add label match
			</Button>
			{#if condition.error}<ErrorMessage>{condition.error}</ErrorMessage>{/if}
		{:else if assignment.conditionMode === 'advanced'}
			<CelConditionEditor
				name={assignmentField(index, 'advancedCondition')}
				bind:value={assignment.advancedCondition}
				{environments}
				error={condition.error ?? undefined}
				{disabled}
			/>
		{/if}
		<Select
			label="When it expires"
			name={assignmentField(index, 'expiryMode')}
			value={assignment.expiryMode}
			{disabled}
			onchange={(event) => {
				assignment.expiryMode = event.currentTarget.value === 'at' ? 'at' : 'never';
				if (assignment.expiryMode === 'at' && !assignment.timeZone)
					assignment.timeZone = browserTimeZone();
			}}
		>
			<option value="never">Never expires</option>
			<option value="at">Set an expiry date and time</option>
		</Select>
		{#if assignment.expiryMode === 'at'}
			<input type="hidden" name={assignmentField(index, 'timeZone')} value={assignment.timeZone} />
			<TextField
				type="datetime-local"
				label="Expiry date and time"
				description={`Time zone: ${assignment.timeZone}`}
				name={assignmentField(index, 'localExpiry')}
				bind:value={assignment.localExpiry}
				error={expiry.error ?? undefined}
				{disabled}
			/>
		{/if}
	</div>
{/snippet}

{#if fieldsOnly}
	{#if role.description}<BodyShort>{role.description}</BodyShort>{/if}
	{@render fields()}
{:else}
	<section class="assignment" aria-labelledby={`${uid}-title`}>
		<input type="hidden" name="roleID" value={assignment.roleID} />
		<Heading as="h3" size="xsmall" id={`${uid}-title`}>{role.name}</Heading>
		{#if role.description}<BodyShort>{role.description}</BodyShort>{/if}
		<div class="assignment-summary">
			<BodyShort>
				{#if condition.error}
					Scope incomplete
				{:else if assignment.conditionMode === 'none'}
					{tenant ? 'No restrictions on this assignment' : 'No restrictions within this team'}
				{:else if assignment.conditionMode === 'advanced'}
					CEL: <code>{condition.condition}</code>
				{:else}
					{#if assignment.environments.length}Environments: {assignment.environments.join(
							', '
						)}{/if}
					{#if assignment.environments.length && assignment.labels.length}
						·
					{/if}
					{#if assignment.labels.length}
						Labels (all must match): {assignment.labels
							.map((label) => `${label.key.trim()} = ${JSON.stringify(label.value)}`)
							.join(', ')}
					{/if}
				{/if}
			</BodyShort>
			<BodyShort>
				{#if expiryLabel}
					Expires <time datetime={expiry.expiresAt?.toISOString()}>{expiryLabel}</time>
				{:else if assignment.expiryMode === 'never'}
					Never expires
				{:else}
					Expiry incomplete
				{/if}
			</BodyShort>
		</div>
		<ReadMore header={`Configure ${role.name}`} {defaultOpen}>
			{@render fields()}
		</ReadMore>
	</section>
{/if}

<style>
	.assignment {
		display: grid;
		min-width: 0;
		gap: var(--nais-space-8);
		padding: var(--nais-space-16);
		border: var(--sh-border-width) solid var(--border);
		border-radius: var(--nais-radius-8);
		background: var(--card);
	}
	.assignment-summary {
		display: flex;
		flex-wrap: wrap;
		gap: var(--nais-space-4) var(--nais-space-16);
		overflow-wrap: anywhere;
	}
	.assignment-summary code {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
	.assignment-fields {
		display: grid;
		gap: var(--nais-space-12);
	}
	.assignment-fields :global(button) {
		justify-self: start;
	}
	.label-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
		gap: var(--nais-space-8);
		align-items: end;
	}
	@media (max-width: 767px) {
		.label-row {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
