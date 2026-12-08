<script lang="ts">
	import { resolve } from '$app/paths';
	import DeploymentHistoryNotice from '#lib/domain/activity/DeploymentHistoryNotice.svelte';
	import DeploymentListItem from '#lib/domain/list-items/DeploymentListItem.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import Collection from '#lib/ui/Collection.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import { changeParams } from '#lib/utils/searchparams.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let { Deployments } = $derived(data);

	let after: string = $derived($Deployments.variables?.after ?? '');
	let before: string = $derived($Deployments.variables?.before ?? '');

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
</script>

<DeploymentHistoryNotice
	activityLogHref={resolve('/(console)/team/[team]/activity-log', { team: data.teamSlug })}
/>

<GraphErrors errors={$Deployments.errors} />

{#if $Deployments.data}
	<Collection title="Deployments" count={$Deployments.data.team.deployments.pageInfo.totalCount}>
		{#each $Deployments.data.team.deployments.edges as { node: deployment } (deployment.id)}
			<DeploymentListItem {deployment} showEnv />
		{/each}
	</Collection>

	<Pagination
		page={$Deployments.data.team.deployments.pageInfo}
		loaders={{
			loadPreviousPage: () => {
				changeQuery({
					after: '',
					before: $Deployments.data?.team.deployments.pageInfo.startCursor ?? ''
				});
			},
			loadNextPage: () => {
				changeQuery({
					before: '',
					after: $Deployments.data?.team.deployments.pageInfo.endCursor ?? ''
				});
			}
		}}
	/>
{/if}
