<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { page } from '$app/state';
	import { graphql } from '$houdini';
	import WorkloadActivityCard from '#lib/domain/activity/WorkloadActivityCard.svelte';
	import CostOverviewChart from '#lib/domain/cost/CostOverviewChart.svelte';
	import CriticalIssuesCard from '#lib/domain/issues/CriticalIssuesCard.svelte';
	import Labels from '#lib/domain/labels/Labels.svelte';
	import Persistence from '#lib/domain/persistence/Persistence.svelte';
	import Configs from '#lib/domain/resources/Configs.svelte';
	import Secrets from '#lib/domain/resources/Secrets.svelte';
	import ServiceAccountBinding from '#lib/domain/resources/ServiceAccountBinding.svelte';
	import JobResources from '#lib/domain/workload/JobResources.svelte';
	import {
		jobPermissions,
		workloadActionDisabledReason
	} from '#lib/domain/workload/actionAccess.js';
	import RecentWorkloadEvents from '#lib/domain/workload/RecentWorkloadEvents.svelte';
	import WorkloadDeploy from '#lib/domain/workload/WorkloadDeploy.svelte';
	import WorkloadHealth from '#lib/domain/workload/WorkloadHealth.svelte';
	import Confirm from '#lib/ui/Confirm.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import SectionBoundary from '#lib/ui/SectionBoundary.svelte';
	import SurfaceCard from '#lib/ui/SurfaceCard.svelte';
	import Time from '#lib/ui/Time.svelte';
	import { Alert, BodyShort, Heading, Loader } from '#lib/shadcn/ui/index.js';
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';
	import Runs from './Runs.svelte';
	import Schedule from './Schedule.svelte';

	let { data }: PageProps = $props();
	let { Job, JobDeployment, JobRunsList, JobWorkloadEvents, teamSlug, workloadAccess } =
		$derived(data);

	onMount(() => {
		const interval = setInterval(() => {
			JobDeployment.fetch({ policy: 'CacheAndNetwork' });
		}, 10_000);
		return () => clearInterval(interval);
	});

	let runsComponent: ReturnType<typeof Runs> | undefined = $state();

	let jobData = $derived(Job ? $Job.data : undefined);
	let jobErrors = $derived(Job ? $Job.errors : undefined);
	let jobFetching = $derived(Job ? $Job.fetching : false);
	let job = $derived(jobData?.team?.environment?.job ?? null);
	const deleteRunReason = $derived(
		workloadActionDisabledReason(workloadAccess, job?.id ?? '', jobPermissions.delete)
	);

	const deleteJobRunMutation = graphql(`
		mutation DeleteJobRun($teamSlug: Slug!, $environment: String!, $runName: String!) {
			deleteJobRun(
				input: { teamSlug: $teamSlug, environmentName: $environment, runName: $runName }
			) {
				success
			}
		}
	`);

	let jobName = $derived(page.params.job);
	let environment = $derived(page.params.env);

	let criticalEdges = $derived(
		job?.issues.edges.filter((e) => e.node.severity === 'CRITICAL') ?? []
	);
	const recentRuns = $derived($JobRunsList.data?.team?.environment?.job?.runs.edges.slice(0, 10));
	const succeededRuns = $derived(
		recentRuns?.filter(({ node }) => node.status.state === 'SUCCEEDED').length
	);

	let deleteConfirmOpen = $state(false);
	let deleteRunName = $state('');

	const handleDeleteRun = (runName: string) => {
		deleteRunName = runName;
		deleteConfirmOpen = true;
	};

	const confirmDeleteRun = async () => {
		if (!jobName || !environment || deleteRunReason) return;

		const resp = await deleteJobRunMutation.mutate({
			teamSlug,
			environment,
			runName: deleteRunName
		});

		if ($deleteJobRunMutation.errors) return;
		if (!resp.data?.deleteJobRun.success) return;

		deleteRunName = '';
		setTimeout(() => runsComponent?.refetch(), 500);
	};
</script>

<GraphErrors errors={jobErrors} />

{#if jobFetching}
	<div
		style="display: flex; justify-content: center; align-items: center; height: 500px;"
		role="status"
		aria-label="Loading"
	>
		<Loader size="3xlarge" />
	</div>
{/if}

{#if job}
	<div class="wrapper">
		<div class="job-content">
			<div class="main-section">
				<Heading as="h2" class="sr-only">Overview</Heading>
				{#if job?.deletionStartedAt}
					<Alert variant="info" size="small" fullWidth={false}>
						This job is being deleted. Deletion started <Time
							time={job.deletionStartedAt}
							distance
						/>. If the deletion is taking too long, contact the Nais team.
					</Alert>
				{/if}
				{#if criticalEdges.length > 0}
					<CriticalIssuesCard
						title={`Critical issues (${criticalEdges.length})`}
						viewAllHref="{consoleBase}/team/{page.params.team}/{page.params.env}/job/{page.params
							.job}/issues"
						issues={criticalEdges}
					/>
				{/if}
				<WorkloadHealth
					{teamSlug}
					environment={environment ?? ''}
					workload={job?.name ?? ''}
					workloadType="job"
					v0sHealth={data.JobHealthV0s}
					criticalIssues={job?.criticalIssues.pageInfo.totalCount ?? 0}
					warningIssues={job?.warningIssues.pageInfo.totalCount ?? 0}
					todoIssues={job?.todoIssues.pageInfo.totalCount ?? 0}
					totalRuns={recentRuns?.length}
					{succeededRuns}
					loading={jobFetching}
				/>
				{#if teamSlug && environment && jobName}
					<Runs
						bind:this={runsComponent}
						runsQuery={JobRunsList}
						jobPath="/team/{teamSlug}/{environment}/job/{jobName}"
						ondelete={handleDeleteRun}
						{deleteRunReason}
					/>
				{/if}
				<SurfaceCard>
					<div class="configuration-section">
						<Heading as="h2">Configuration</Heading>
						<Schedule
							schedule={job?.schedule}
							scheduleContext={{
								team: job?.team.slug ?? '',
								environment: job?.teamEnvironment.environment.name ?? '',
								job: job?.name ?? ''
							}}
						/>
						<JobResources requests={job?.resources.requests} limits={job?.resources.limits} />
					</div>
				</SurfaceCard>
				{#if jobName && environment}
					<CostOverviewChart workload={jobName} {environment} {teamSlug} />
				{/if}
			</div>
			<div class="layout-sidebar">
				<WorkloadDeploy workload={job} legacyDeployDisabled={data.legacyDeployDisabled} />
				<RecentWorkloadEvents
					events={$JobWorkloadEvents.data?.team.environment?.job?.events}
					fetching={$JobWorkloadEvents.fetching}
					failed={Boolean($JobWorkloadEvents.errors?.length)}
					viewAllRoute="/team/[team]/[env]/job/[job]/events"
				/>
				<Persistence workload={job} />
				{#if jobName && environment}
					<Configs workload={jobName} {environment} {teamSlug} />
					<Secrets workload={jobName} {environment} {teamSlug} />
					<ServiceAccountBinding workload={jobName} {environment} {teamSlug} />
				{/if}
				<SectionBoundary message="Labels failed to render.">
					<Labels labels={job.labels ?? []} />
				</SectionBoundary>
				{#if environment && jobName}
					<SectionBoundary message="Workload activity failed to render.">
						<WorkloadActivityCard
							{teamSlug}
							env={environment}
							workload={jobName}
							workloadType="job"
							viewAllHref="{consoleBase}/team/{teamSlug}/{environment}/job/{jobName}/activity-log"
						/>
					</SectionBoundary>
				{/if}
			</div>
		</div>

		<Confirm
			confirmText="Delete"
			variant="danger"
			bind:open={deleteConfirmOpen}
			onconfirm={confirmDeleteRun}
			oncancel={() => {
				deleteRunName = '';
			}}
		>
			{#snippet header()}
				<Heading>Delete job run</Heading>
			{/snippet}
			<GraphErrors errors={$deleteJobRunMutation.errors} />
			<BodyShort>
				Are you sure you want to delete the job run <strong>{deleteRunName}</strong>?
			</BodyShort>
		</Confirm>
	</div>
{/if}

<style>
	.wrapper {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-layout);
	}

	.main-section {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-layout);
	}

	.job-content {
		display: grid;
		grid-template-columns: 1fr 300px;
		gap: var(--nais-space-16);
	}

	.configuration-section {
		display: flex;
		flex-direction: column;
		gap: var(--spacing-layout);
	}

	/* Mobile responsive layout */
	@media (max-width: 767px), (max-height: 500px) {
		.job-content {
			grid-template-columns: 1fr;
			gap: var(--spacing-layout);
		}
	}
</style>
