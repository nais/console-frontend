<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { ActivityLogEntryResourceType } from '$houdini';
	import { actionDisabledReason } from '#lib/domain/access/actionAccess.js';
	import ButtonWithDisabledReason from '#lib/ui/ButtonWithDisabledReason.svelte';
	import TeamActivityCard from '#lib/domain/activity/TeamActivityCard.svelte';
	import ServiceAccountListItem from '#lib/domain/list-items/ServiceAccountListItem.svelte';
	import CollapsibleSidebar from '#lib/ui/CollapsibleSidebar.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import Collection from '#lib/ui/Collection.svelte';
	import PageModal, { pageModalClick } from '#lib/ui/PageModal.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import { changeParams } from '#lib/utils/searchparams.js';
	import { BodyLong } from '#lib/shadcn/ui/index.js';
	import { PlusIcon } from '#lib/icons/index.js';
	import type { PageProps } from './$types';
	import CreatePage from './create/+page.svelte';

	let { data }: PageProps = $props();
	let { TeamServiceAccounts, teamSlug } = $derived(data);
	const createReason = $derived(
		actionDisabledReason(data.serviceAccountCreateAccess, 'service_accounts.create')
	);

	const serviceAccounts = $derived($TeamServiceAccounts.data?.team.serviceAccounts);

	const after: string = $derived($TeamServiceAccounts.variables?.after ?? '');
	const before: string = $derived($TeamServiceAccounts.variables?.before ?? '');

	const changeQuery = (params: { after?: string; before?: string } = {}) => {
		changeParams({
			before: params.before ?? before,
			after: params.after ?? after
		});
	};

	const createUrl = $derived(`/team/${teamSlug}/settings/service_accounts/create`);
</script>

<GraphErrors errors={$TeamServiceAccounts.errors} />

<div class="layout-two-column">
	<div>
		<BodyLong spacing>
			Service accounts are machine-users that can be used to interact with the Nais API, for example
			to query or manage the team's resources.
		</BodyLong>

		{#if serviceAccounts && serviceAccounts.edges.length > 0}
			<Collection title="Service accounts" count={serviceAccounts.pageInfo.totalCount}>
				{#snippet actions()}
					<ButtonWithDisabledReason
						size="small"
						variant="secondary"
						icon={PlusIcon}
						as="a"
						href={createUrl}
						onclick={pageModalClick}
						reason={createReason}
					>
						Create service account
					</ButtonWithDisabledReason>
				{/snippet}
				{#each serviceAccounts.edges as { node: sa } (sa.id)}
					<ServiceAccountListItem
						serviceAccount={sa}
						href="{consoleBase}/team/{teamSlug}/settings/service_accounts/{sa.id}"
					/>
				{/each}
			</Collection>
			<Pagination
				page={serviceAccounts.pageInfo}
				loaders={{
					loadPreviousPage: () => {
						changeQuery({ before: serviceAccounts.pageInfo.startCursor ?? '', after: '' });
					},
					loadNextPage: () => {
						changeQuery({ after: serviceAccounts.pageInfo.endCursor ?? '', before: '' });
					}
				}}
			/>
		{:else if serviceAccounts}
			<ButtonWithDisabledReason
				size="small"
				variant="secondary"
				icon={PlusIcon}
				as="a"
				href={createUrl}
				onclick={pageModalClick}
				reason={createReason}
			>
				Create service account
			</ButtonWithDisabledReason>
			<BodyLong><strong>No service accounts found.</strong></BodyLong>
		{/if}
	</div>

	<CollapsibleSidebar>
		{#snippet extras()}
			<TeamActivityCard
				{teamSlug}
				viewAllHref="{consoleBase}/team/{teamSlug}/activity-log"
				filter={{ resourceTypes: [ActivityLogEntryResourceType.SERVICE_ACCOUNT] }}
			/>
		{/snippet}
	</CollapsibleSidebar>
</div>

{#if !createReason}
	<PageModal content={CreatePage} header="Create service account" />
{/if}
