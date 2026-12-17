<script lang="ts">
	import { Alert, Heading } from '#lib/shadcn/ui/index.js';
	import type { PageProps } from './$types';
	import StsIssuerEditor from './StsIssuerEditor.svelte';

	let { data }: PageProps = $props();
</script>

<section class="features" aria-labelledby="sts-heading">
	<div class="intro">
		<Heading id="sts-heading" as="h2">External subject-token issuers</Heading>
		<p>
			Give each issuer a unique alias and enter its exact HTTPS URL, including any port or trailing
			slash. Saving changes requests an STS restart for that environment only.
		</p>
	</div>

	{#if !data.configurations}
		<Alert variant="error">Could not load the environments.</Alert>
	{:else}
		{#each data.configurations as environment (environment.id)}
			<div class="environment">
				{#if 'configuration' in environment}
					<StsIssuerEditor
						environment={environment.name}
						configuration={environment.configuration}
					/>
				{:else}
					<Heading as="h3">{environment.name}</Heading>
					<Alert variant="error">{environment.error}</Alert>
				{/if}
			</div>
		{:else}
			<p>No environments are available.</p>
		{/each}
	{/if}
</section>

<style>
	.features,
	.environment {
		display: grid;
		gap: var(--nais-space-16);
	}

	.intro {
		display: grid;
		gap: var(--nais-space-4);
	}

	.intro p {
		max-inline-size: 72ch;
		margin: 0;
		color: var(--muted-foreground);
	}

	.environment {
		min-width: 0;
		padding: var(--nais-space-16);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: var(--card);
		color: var(--card-foreground);
	}
</style>
