<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Alert, Heading, Select } from '#lib/shadcn/ui/index.js';
	import type { PageProps } from './$types';
	import StsIssuerEditor from './StsIssuerEditor.svelte';

	let { data }: PageProps = $props();
	let { AdminFeatureEnvironments, AdminStsConfiguration } = $derived(data);
	let environments = $derived($AdminFeatureEnvironments.data?.environments.nodes ?? []);
	let configuration = $derived($AdminStsConfiguration?.data?.admin?.stsConfiguration);

	function selectEnvironment(event: Event & { currentTarget: HTMLSelectElement }) {
		const url = new URL(page.url);
		const environment = event.currentTarget.value;
		if (environment) url.searchParams.set('environment', environment);
		else url.searchParams.delete('environment');
		void goto(url, { keepFocus: true });
	}
</script>

<section class="features" aria-labelledby="sts-heading">
	<Heading id="sts-heading" as="h2">Security Token Service (STS)</Heading>
	<p>
		Manage the external issuers whose tokens STS can exchange in each environment. Saved changes do
		not affect token exchange yet; STS does not read these settings.
	</p>

	{#if $AdminFeatureEnvironments.errors?.length}
		<Alert variant="error">Could not load the environments.</Alert>
	{:else if environments.length === 0}
		<p>No environments are available.</p>
	{:else}
		<div class="environment-picker">
			<Select label="Environment" value={data.environment} onchange={selectEnvironment}>
				<option value="">Select an environment</option>
				{#each environments as environment (environment.id)}
					<option value={environment.name}>{environment.name}</option>
				{/each}
			</Select>
		</div>
	{/if}

	{#if $AdminStsConfiguration?.errors?.length}
		<Alert variant="error">
			{$AdminStsConfiguration.errors[0].message ?? 'Could not load the STS configuration.'}
		</Alert>
	{:else if configuration}
		{#key data.environment}
			<StsIssuerEditor environment={data.environment} {configuration} />
		{/key}
	{:else if data.environment && !$AdminStsConfiguration?.fetching}
		<Alert variant="error">Could not load the STS configuration.</Alert>
	{/if}
</section>

<style>
	.features {
		display: grid;
		gap: var(--nais-space-16);
	}

	.environment-picker {
		max-width: 20rem;
	}
</style>
