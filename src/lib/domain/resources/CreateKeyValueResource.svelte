<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { goto } from '$app/navigation';
	import { graphql } from '$houdini';
	import CreationSubmit from '#lib/domain/persistence/CreationSubmit.svelte';
	import { creationPermissions } from '#lib/domain/persistence/creationAccess.js';
	import { createAccessCheck } from '#lib/domain/persistence/creationAccess.svelte.js';
	import {
		BodyShort,
		Button,
		ErrorMessage,
		Heading,
		Modal,
		Select,
		TextField
	} from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { untrack } from 'svelte';

	let {
		kind: resourceKind,
		team,
		environments,
		callerID,
		open = $bindable()
	}: {
		kind: 'secret' | 'config';
		team: string;
		environments: { name: string; existingNames: string[] }[];
		callerID: string | undefined;
		open: boolean;
	} = $props();

	const kind = untrack(() => resourceKind);
	const formID = $props.id();
	let chosenEnvironment = $state('');
	let name = $state('');
	let submitting = $state(false);
	let missingResult = $state(false);

	const environment = $derived(
		environments.find((option) => option.name === chosenEnvironment) ?? environments[0]
	);
	const selectedEnvironment = $derived(environment?.name ?? '');
	const heading = kind === 'secret' ? 'Create New Secret' : 'Create New Config';
	const validationError = $derived.by(() => {
		if (!name) return '';
		if (environment?.existingNames.includes(name)) return 'Already exists in environment';
		if (name.length > 253) return 'Must be no more than 253 characters';
		if (/[A-Z]/.test(name)) return 'Must be lowercase';
		if (!/^[a-z0-9]/.test(name)) return 'Must start with a letter or number';
		if (!/^[-a-z0-9]+$/.test(name)) return 'Can only contain letters, numbers, or -';
		return '';
	});
	const access = createAccessCheck(
		kind === 'secret' ? creationPermissions.secret : creationPermissions.config,
		() => ({
			callerID,
			teamSlug: team,
			environmentName: selectedEnvironment,
			resourceName: validationError ? '' : name,
			proposedLabels: []
		})
	);

	const createSecret = graphql(`
		mutation createSecret($name: String!, $team: Slug!, $env: String!) {
			createSecret(input: { name: $name, team: $team, environment: $env }) {
				secret {
					id
					name
					teamEnvironment {
						environment {
							name
						}
					}
				}
			}
		}
	`);
	const createConfig = graphql(`
		mutation createConfig($name: String!, $team: Slug!, $env: String!) {
			createConfig(input: { name: $name, teamSlug: $team, environmentName: $env }) {
				config {
					id
					name
					teamEnvironment {
						environment {
							name
						}
					}
				}
			}
		}
	`);
	const mutationErrors = $derived(kind === 'secret' ? $createSecret.errors : $createConfig.errors);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!access.allowed || submitting) return;
		submitting = true;
		missingResult = false;
		const input = { name, team, env: selectedEnvironment };
		try {
			const result =
				kind === 'secret' ? await createSecret.mutate(input) : await createConfig.mutate(input);
			if (result.errors?.length) return;
			const created =
				result.data &&
				('createSecret' in result.data
					? result.data.createSecret.secret
					: result.data.createConfig.config);
			if (!created) {
				missingResult = true;
				return;
			}
			open = false;
			await goto(
				consoleBase +
					`/team/${input.team}/${created.teamEnvironment.environment.name}/${kind}/${created.name}`
			);
		} finally {
			submitting = false;
		}
	}
</script>

<Modal bind:open width="medium">
	{#snippet header()}
		<Heading as="h2" size="large">{heading}</Heading>
	{/snippet}
	<BodyShort size="medium" spacing>
		A {kind} is a named set of key-value pairs.
	</BodyShort>
	<form id={formID} onsubmit={submit}>
		<Select
			size="small"
			label="Environment"
			value={selectedEnvironment}
			onchange={(event) => (chosenEnvironment = event.currentTarget.value)}
		>
			{#snippet description()}
				The environment in which the {kind} will be created.
			{/snippet}
			{#each environments as option (option.name)}
				<option value={option.name}>{option.name}</option>
			{/each}
		</Select>
		<TextField size="small" label="Name" bind:value={name} error={validationError}>
			{#snippet description()}
				The name is only used to reference the {kind} in your workload manifest.
				<br />
				<i>Example: my-{kind}</i>
			{/snippet}
		</TextField>
	</form>
	<GraphErrors errors={mutationErrors} />
	{#if missingResult}
		<ErrorMessage role="alert">Unable to confirm that the {kind} was created.</ErrorMessage>
	{/if}

	{#snippet footer()}
		<CreationSubmit {access} form={formID} size="small" loading={submitting} disabled={submitting}>
			Create
		</CreationSubmit>
		<Button variant="secondary" size="small" onclick={() => (open = false)}>Cancel</Button>
	{/snippet}
</Modal>

<style>
	form {
		display: grid;
		gap: var(--nais-space-16);
	}
</style>
