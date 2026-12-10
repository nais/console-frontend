<script lang="ts">
	import PostgresBackupRetentionField from '#lib/domain/postgres/PostgresBackupRetentionField.svelte';
	import PostgresConfigurationFields from '#lib/domain/postgres/PostgresConfigurationFields.svelte';
	import PostgresExtensionFields from '#lib/domain/postgres/PostgresExtensionFields.svelte';
	import { quantityInUnits } from '#lib/domain/postgres/forms.js';
	import { Alert, BodyShort, Button, ReadMore, Switch } from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { enhance } from '$app/forms';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	let { EditPostgres } = $derived(data);
	let postgres = $derived($EditPostgres.data?.team.environment.postgres);
	let availableExtensions = $derived(
		$EditPostgres.data?.team.environment.environment.availableValues.postgresExtensions.values
	);
	let submitting = $state(false);
	let autoExplain = $derived(form?.autoExplain ?? postgres?.autoExplain ?? false);
	const uid = $props.id();
	let backupRetentionDays = $derived(
		form?.backupRetentionDays ?? String(postgres?.backupRetentionDays ?? '')
	);
</script>

<GraphErrors errors={$EditPostgres.errors} />
{#if postgres && availableExtensions && !$EditPostgres.errors?.length}
	<form
		method="POST"
		use:enhance={() => {
			submitting = true;
			return async ({ update }) => {
				try {
					await update();
				} finally {
					submitting = false;
				}
			};
		}}
	>
		<BodyShort>
			Update configuration for {postgres.name}. Changes are applied asynchronously.
		</BodyShort>
		<PostgresConfigurationFields
			errors={form?.errors}
			editing
			cpu={form?.cpu ?? quantityInUnits(postgres.resources.cpu, 'cores')}
			memory={form?.memory ?? quantityInUnits(postgres.resources.memory, 'GiB')}
			diskSize={form?.diskSize ?? quantityInUnits(postgres.resources.diskSize, 'GiB')}
			currentDiskSize={quantityInUnits(postgres.resources.diskSize, 'GiB')}
			highAvailability={form?.highAvailability ?? postgres.highAvailability}
		/>
		<div>
			<input type="hidden" name="autoExplainPresent" value="true" />
			<input
				type="hidden"
				name="initialAutoExplain"
				value={String(form?.initialAutoExplain ?? postgres.autoExplain)}
			/>
			<Switch
				name="autoExplain"
				bind:checked={autoExplain}
				aria-describedby="{uid}-auto-explain-description"
			>
				Enable query plan logging (auto_explain)
			</Switch>
			<BodyShort size="small" id="{uid}-auto-explain-description">
				Logs JSON execution plans for queries taking at least one second. Both enabling and
				disabling require a rolling restart. Saving confirms the configured value, not that the
				restart has completed.
			</BodyShort>
			{#if autoExplain}
				<Alert variant="warning">
					<BodyShort><strong>Sensitive data</strong></BodyShort>
					<BodyShort>
						Execution plans may contain sensitive data, including actual parameter values embedded
						in plan expressions, even when explicit parameter logging is disabled. Only enable this
						feature if such data is permitted in your application’s logs.
					</BodyShort>
				</Alert>
			{/if}
			<ReadMore header="Logging overhead" size="small">
				<BodyShort>
					Plans include actual row counts and buffer usage. Instrumentation adds overhead even for
					queries below the one-second threshold.
				</BodyShort>
			</ReadMore>
		</div>
		<PostgresExtensionFields
			available={availableExtensions}
			selected={form?.extensions ?? postgres.extensions}
			initial={form?.initialExtensions ?? postgres.extensions}
		/>
		<PostgresBackupRetentionField
			editing
			bind:value={backupRetentionDays}
			diskSizeGiB={Number(quantityInUnits(postgres.resources.diskSize, 'GiB')) || undefined}
		/>
		{#if form?.error}<Alert variant="error">{form.error}</Alert>{/if}
		<Button type="submit" loading={submitting}>Save changes</Button>
	</form>
{/if}

<style>
	form {
		display: grid;
		gap: var(--nais-space-16);
		max-width: var(--nais-breakpoint-sm);
	}
</style>
