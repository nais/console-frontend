<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { docURL } from '#lib/doc.js';
	import DeploymentHistoryNotice from '#lib/domain/activity/DeploymentHistoryNotice.svelte';
	import DeploymentListItem from '#lib/domain/list-items/DeploymentListItem.svelte';
	import DocsLink from '#lib/ui/DocsLink.svelte';
	import ExternalLink from '#lib/ui/ExternalLink.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import Collection from '#lib/ui/Collection.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import { extractIdFromUrl } from '#lib/utils/extractIdFromUrl.js';
	import { changeParams } from '#lib/utils/searchparams.js';
	import { BodyLong } from '#lib/shadcn/ui/index.js';
	import { tick } from 'svelte';
	import type { PageProps } from './$types';

	let { data, params }: PageProps = $props();

	let { JobDeploys } = $derived(data);

	let after: string = $derived($JobDeploys.variables?.after ?? '');
	let before: string = $derived($JobDeploys.variables?.before ?? '');

	const changeQuery = (
		params: {
			after?: string;
			before?: string;
		} = {}
	) => {
		changeParams({
			before: params.before ?? before,
			after: params.after ?? after
		});
	};

	let highlightId = $state('');

	$effect(() => {
		const deployId = page.url.searchParams.get('deployId');
		if (!deployId || !$JobDeploys.data) return;

		highlightId = deployId;

		let attempts = 0;

		const tryScroll = async () => {
			await tick(); // wait for DOM to update

			const el = document.getElementById(deployId);
			if (el) {
				el.scrollIntoView({ behavior: 'smooth', block: 'center' });
			} else if (attempts < 10) {
				attempts++;
				setTimeout(tryScroll, 100); // try again in 100ms
			}
		};

		tryScroll();
	});
</script>

<DeploymentHistoryNotice
	activityLogHref={resolve('/(console)/team/[team]/[env]/job/[job]/activity-log', params)}
	scope="this job"
/>

<GraphErrors errors={$JobDeploys.errors} />

{#if $JobDeploys.data}
	{const deploys = $derived($JobDeploys.data.team.environment.job.deployments)}
	<div class="wrapper">
		<div>
			{#if deploys.pageInfo.totalCount === 0}
				<Collection title="Deployments" count={0}>
					<div class="empty-state">
						<BodyLong>
							<strong>No deployments found.</strong> Deployments are listed here once a workload has
							been deployed.
							<ExternalLink href={docURL('/build/')}>
								Learn more about builds and deployments in Nais.
							</ExternalLink>
						</BodyLong>
					</div>
				</Collection>
			{:else}
				<Collection title="Deployments" count={deploys.pageInfo.totalCount}>
					{#snippet actions()}
						<DocsLink path="/build/" />
					{/snippet}
					{#each deploys.edges as { node: deployment } (deployment.id)}
						{const id = $derived(extractIdFromUrl(deployment.triggerUrl ?? ''))}
						<div {id} class:highlight-in={id !== '' && highlightId !== '' && id === highlightId}>
							<DeploymentListItem {deployment} />
						</div>
					{/each}
				</Collection>
				<Pagination
					page={deploys.pageInfo}
					loaders={{
						loadPreviousPage: () => {
							changeQuery({
								after: '',
								before:
									$JobDeploys.data?.team.environment.job.deployments.pageInfo.startCursor ?? ''
							});
						},
						loadNextPage: () => {
							changeQuery({
								before: '',
								after: $JobDeploys.data?.team.environment.job.deployments.pageInfo.endCursor ?? ''
							});
						}
					}}
				/>
			{/if}
		</div>
	</div>
{/if}

<style>
	.wrapper {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-24);
	}

	.empty-state {
		padding: var(--nais-space-16) var(--nais-space-24);
	}

	[id] {
		transition:
			background-color 0.8s ease,
			border-left-color 0.8s ease,
			border-left-width 0.8s ease,
			opacity 0.8s ease,
			padding-left 0.8s ease;
	}

	.highlight-in {
		background-color: var(--nais-blue-400);
		padding-left: var(--nais-space-8);
		opacity: 1;
		border-left-width: 4px;
	}
</style>
