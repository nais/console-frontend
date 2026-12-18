<script lang="ts">
	import { Alert, Table, Tbody, Td, Th, Thead, Tr } from '#lib/shadcn/ui/index.js';
	import Pagination from '#lib/ui/Pagination.svelte';
	import Time from '#lib/ui/Time.svelte';
	import { page } from '$app/state';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let { ReconcilerLogs } = $derived(data);
	const node = $derived($ReconcilerLogs.data?.node);
	const connection = $derived(node?.__typename === 'Reconciler' ? node.errors : undefined);
	let pagination = $state.raw<{ store: typeof ReconcilerLogs; failed: boolean }>();
	const fetching = $derived(pagination?.store === ReconcilerLogs && !pagination.failed);
	const requestFailed = $derived(pagination?.store === ReconcilerLogs && pagination.failed);
	const hasErrors = $derived(requestFailed || Boolean($ReconcilerLogs.errors?.length));

	async function loadPage(direction: 'loadPreviousPage' | 'loadNextPage') {
		if (fetching || requestFailed) return;
		const request = { store: ReconcilerLogs, failed: false };
		pagination = request;
		try {
			await request.store[direction]();
		} catch {
			if (pagination === request) {
				pagination = { store: request.store, failed: true };
			}
		} finally {
			if (pagination === request) pagination = undefined;
		}
	}
</script>

{#if hasErrors}
	<Alert variant="error">
		{#if connection && !requestFailed}
			Some reconciler log data could not be loaded.
		{:else}
			Could not load the requested reconciler logs.
		{/if}
		{#if !connection || requestFailed}
			<a href={page.url.pathname + page.url.search} data-sveltekit-reload>Load first page</a>
		{/if}
	</Alert>
{/if}

{#if connection}
	<div class="table-scroll" role="region" aria-label="Reconciler logs table">
		<Table size="small">
			<Thead>
				<Tr>
					<Th>Message</Th>
					<Th>Team</Th>
					<Th>Timestamp</Th>
				</Tr>
			</Thead>
			<Tbody>
				{#each connection.edges as { node: error } (error.id)}
					<Tr>
						<Td><span class="message">{error.message}</span></Td>
						<Td><a href="/team/{error.team.slug}">{error.team.slug}</a></Td>
						<Td><Time time={error.createdAt} distance={true} /></Td>
					</Tr>
				{:else}
					{#if !hasErrors}
						<Tr><Td colspan={999}><em>No reconciler errors at the moment.</em></Td></Tr>
					{/if}
				{/each}
			</Tbody>
		</Table>
	</div>
	{#if !requestFailed && (connection.pageInfo.hasPreviousPage || connection.pageInfo.hasNextPage)}
		<Pagination
			page={connection.pageInfo}
			{fetching}
			loaders={{
				loadPreviousPage: () => loadPage('loadPreviousPage'),
				loadNextPage: () => loadPage('loadNextPage')
			}}
		/>
	{/if}
{/if}

<style>
	.message {
		word-break: break-word;
		white-space: pre-line;
	}
</style>
