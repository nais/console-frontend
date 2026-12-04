<script lang="ts">
	import { Heading } from '#lib/shadcn/ui/index.js';
	import ApplicationUpdatedActivityLogEntryText from '../../src/lib/domain/activity/shared/texts/ApplicationUpdatedActivityLogEntryText.svelte';
	import JobUpdatedActivityLogEntryText from '../../src/lib/domain/activity/shared/texts/JobUpdatedActivityLogEntryText.svelte';

	const common = {
		id: 'update',
		actor: 'github-repo:nais/example',
		createdAt: new Date('2026-12-01T10:00:00Z'),
		environmentName: 'dev-gcp',
		message: 'Updated',
		resourceName: 'example',
		teamSlug: 'nais'
	};
	const registry =
		'europe-north1-docker.pkg.dev/nais-management-233d/repr/representasjon-fullmakt-ui';
	const fields = [
		{
			field: 'metadata.annotations.deploy.nais.io/github-workflow-run-url',
			oldValue: 'https://github.com/nais/example/actions/runs/40493872228',
			newValue: null
		},
		{
			field: 'metadata.finalizers[0]',
			oldValue: 'naiserator.nais.io/finalizer',
			newValue: null
		},
		{
			field: 'spec.image',
			oldValue: `${registry}:2026.12.01-07.21-a5aa815@sha256:${'a'.repeat(64)}`,
			newValue: `${registry}:2026.12.01-07.27-ad4ef25@sha256:${'b'.repeat(64)}`
		},
		{
			field: 'metadata.annotations.kubernetes.io/change-cause',
			oldValue: 'nais deploy:\ncommit f5bc049cbd\nworkflow completed',
			newValue: ''
		}
	];
</script>

<main>
	<Heading as="h1">Activity updates</Heading>
	<section aria-label="Application update">
		<ApplicationUpdatedActivityLogEntryText
			data={{
				...common,
				__typename: 'ApplicationUpdatedActivityLogEntry',
				resourceType: 'APP',
				applicationUpdated: { changedFields: fields }
			}}
			mode="full"
		/>
	</section>
	<section aria-label="Job update">
		<JobUpdatedActivityLogEntryText
			data={{
				...common,
				__typename: 'JobUpdatedActivityLogEntry',
				resourceType: 'JOB',
				jobUpdated: { changedFields: fields }
			}}
			mode="full"
		/>
	</section>
</main>

<style>
	main {
		display: grid;
		gap: var(--nais-space-24);
		padding: var(--nais-space-16);
	}

	section {
		min-width: 0;
	}
</style>
