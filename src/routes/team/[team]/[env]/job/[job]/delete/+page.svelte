<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { goto } from '$app/navigation';
	import { type DeleteJobPage$result, graphql } from '$houdini';
	import PersistenceItem from '#lib/domain/persistence/PersistenceItem.svelte';
	import WarningIcon from '#lib/icons/WarningIcon.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import Time from '#lib/ui/Time.svelte';
	import { BodyShort, Button, Heading, TextField } from '#lib/shadcn/ui/index.js';
	import { get } from 'svelte/store';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let { DeleteJobPage } = $derived(data);

	let result = $derived($DeleteJobPage.data);

	const deleteJob = graphql(`
		mutation DeleteJob($team: Slug!, $env: String!, $job: String!) {
			deleteJob(input: { teamSlug: $team, environmentName: $env, name: $job }) {
				success
			}
		}
	`);

	let confirmation = $state('');

	const submit = async () => {
		const job = get(DeleteJobPage).data?.team.environment.job;
		if (!job) {
			return;
		}

		const resp = await deleteJob.mutate({
			job: job.name,
			env: job.teamEnvironment.environment.name,
			team: job.team.slug
		});

		if (resp.data?.deleteJob.success) {
			goto(consoleBase + `/team/${job.team.slug}?deleted=job/${job.name}`);
		}
	};

	function hasResourcesToDelete(job: DeleteJobPage$result['team']['environment']['job']) {
		return (
			job.sqlInstances.nodes.filter((s) => s.cascadingDelete).length > 0 ||
			job.bigQueryDatasets.nodes.filter((s) => s.cascadingDelete).length > 0 ||
			job.buckets.nodes.filter((s) => s.cascadingDelete).length > 0
		);
	}

	function hasOrphans(job: DeleteJobPage$result['team']['environment']['job']) {
		return (
			job.sqlInstances.nodes.filter((s) => !s.cascadingDelete).length > 0 ||
			job.bigQueryDatasets.nodes.filter((s) => !s.cascadingDelete).length > 0 ||
			job.buckets.nodes.filter((s) => !s.cascadingDelete).length > 0
		);
	}
</script>

<Heading as="h2"><WarningIcon class="heading-aligned-icon" /> Danger Zone</Heading>
<div class="danger-zone">
	{#if result?.team.environment.job}
		{const job = $derived(result.team.environment.job)}
		{#if job.deletionStartedAt}
			<div class="heading-wrapper">
				<Heading as="h3">Deletion in Progress</Heading>
			</div>
			<BodyShort>
				This job is being deleted. Deletion started <Time time={job.deletionStartedAt} distance />.
				If the deletion is taking too long, contact the Nais team.
			</BodyShort>
		{:else}
			<div class="heading-wrapper">
				<Heading as="h3" spacing>Delete Job {job.name}</Heading>
			</div>

			{#if hasResourcesToDelete(job)}
				<BodyShort>
					In addition to the application the following resources
					<strong>will be permanently deleted</strong>:
				</BodyShort>
			{/if}

			<div>
				{#each job.sqlInstances.nodes.filter((s) => s.cascadingDelete) as node (node.id)}
					<PersistenceItem persistence={node}>
						This will be deleted because <code>cascadingDelete</code> is set to <code>true</code> in the
						manifest.
					</PersistenceItem>
				{/each}
				{#each job.bigQueryDatasets.nodes.filter((s) => s.cascadingDelete) as node (node.id)}
					<PersistenceItem persistence={node}>
						This will be deleted because <code>cascadingDelete</code> is set to <code>true</code> in the
						manifest.
					</PersistenceItem>
				{/each}
				{#each job.buckets.nodes.filter((s) => s.cascadingDelete) as node (node.id)}
					<PersistenceItem persistence={node}>
						This will be deleted because <code>cascadingDelete</code> is set to <code>true</code> in the
						manifest.
					</PersistenceItem>
				{/each}
			</div>

			{#if hasOrphans(job)}
				<BodyShort>
					In addition to deleting the job, the following resources may be orphaned. These resources
					may still exist after the app is deleted and will need to be manually removed:
				</BodyShort>
				<div>
					{#each job.sqlInstances.nodes.filter((s) => !s.cascadingDelete) as node (node.id)}
						<PersistenceItem persistence={node} />
					{/each}
					{#each job.bigQueryDatasets.nodes.filter((s) => !s.cascadingDelete) as node (node.id)}
						<PersistenceItem persistence={node} />
					{/each}
					{#each job.buckets.nodes.filter((s) => !s.cascadingDelete) as node (node.id)}
						<PersistenceItem persistence={node} />
					{/each}
				</div>
			{/if}
			{const expected = $derived(job.teamEnvironment.environment.name + '/' + job.name)}
			<div class="confirmation-wrapper">
				<BodyShort spacing>
					Confirm deletion by writing <strong>{expected}</strong> in the box below and click
					<em>Delete</em>.
				</BodyShort>
				{#if $deleteJob.errors}
					<GraphErrors errors={$deleteJob.errors} />
				{/if}

				<form
					onsubmit={(e: SubmitEvent) => {
						e.preventDefault();
						submit();
					}}
				>
					<div class="field-wrapper">
						<TextField label="" hideLabel bind:value={confirmation} style="width: 100%;" />
					</div>
					<Button
						type="submit"
						disabled={confirmation !== expected}
						variant="danger"
						loading={$DeleteJobPage.fetching}
					>
						Delete
					</Button>
				</form>
			</div>
		{/if}
	{/if}
</div>

<style>
	code {
		font-size: var(--sh-font-size-base);
	}

	form {
		display: flex;
		gap: var(--nais-space-16);
	}

	.field-wrapper {
		width: 100%;
		max-width: 300px;
	}

	.heading-wrapper {
		display: flex;
		gap: var(--nais-space-12);
		align-items: baseline;
	}

	.confirmation-wrapper {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-8);
		margin-top: var(--nais-space-16);
	}
	.danger-zone {
		padding: var(--nais-space-16);
		border-radius: var(--nais-radius-8);
		border: 1px solid var(--destructive-border);
	}

	@media (max-width: 767px), (max-height: 500px) {
		form {
			flex-direction: column;
			align-items: stretch;
		}

		.field-wrapper {
			max-width: none;
		}

		form :global(button) {
			width: 100%;
		}
	}
</style>
