<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import ServiceAccountListItem from '#lib/domain/list-items/ServiceAccountListItem.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import Collection from '#lib/ui/Collection.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import { changeParams } from '#lib/utils/searchparams.js';
	import { BodyLong, Button } from '#lib/shadcn/ui/index.js';
	import { PlusIcon } from '#lib/icons/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let { AdminServiceAccounts } = $derived(data);

	const serviceAccounts = $derived($AdminServiceAccounts.data?.serviceAccounts);

	const after: string = $derived($AdminServiceAccounts.variables?.after ?? '');
	const before: string = $derived($AdminServiceAccounts.variables?.before ?? '');

	const changeQuery = (params: { after?: string; before?: string } = {}) => {
		changeParams({
			before: params.before ?? before,
			after: params.after ?? after
		});
	};
</script>

<GraphErrors errors={$AdminServiceAccounts.errors} />

<div>
	<BodyLong spacing>
		Service accounts are machine-users that can be used to interact with the Nais API. Admin service
		accounts are tenant-wide and not tied to a specific team.
	</BodyLong>

	<div class="actions">
		<Button
			size="small"
			variant="secondary"
			icon={PlusIcon}
			as="a"
			href="{consoleBase}/admin/service_accounts/create"
		>
			Create service account
		</Button>
	</div>

	{#if serviceAccounts && serviceAccounts.edges.length > 0}
		<Collection
			title="{serviceAccounts.pageInfo.totalCount} service account{serviceAccounts.pageInfo
				.totalCount !== 1
				? 's'
				: ''}"
		>
			{#each serviceAccounts.edges as { node: sa } (sa.id)}
				<ServiceAccountListItem
					serviceAccount={sa}
					href="{consoleBase}/admin/service_accounts/{sa.id}"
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
		<BodyLong><strong>No service accounts found.</strong></BodyLong>
	{/if}
</div>

<style>
	.actions {
		margin-bottom: var(--nais-space-16);
	}
</style>
