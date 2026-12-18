<script lang="ts">
	import type { JobRunsListStore } from '$houdini';
	import JobRunListItem from '#lib/domain/list-items/JobRunListItem.svelte';
	import Collection from '#lib/ui/Collection.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import ListItem from '#lib/ui/ListItem.svelte';
	import { Alert, Button, ShSpinner } from '#lib/shadcn/ui/index.js';
	import { onDestroy, onMount } from 'svelte';

	interface Props {
		runsQuery: JobRunsListStore;
		jobPath: string;
		ondelete?: (runName: string) => void;
	}

	let { runsQuery, jobPath, ondelete }: Props = $props();

	type Operation = 'pagination' | 'refresh';

	let runs = $derived($runsQuery.data?.team?.environment?.job?.runs);
	let pending = $state<Operation | null>(null);
	let active: Promise<void> | undefined;
	let refreshRequested = false;
	let destroyed = false;
	let partialPageErrors = $state.raw<{ message: string }[] | null>(null);
	let pageFailure = $state.raw<{ cursor: string | null; errors: { message: string }[] } | null>(
		null
	);
	let loadError = $state<string | null>(null);
	const errors = $derived(loadError ? [{ message: loadError }] : $runsQuery.errors);
	const paginationErrors = $derived(
		runs?.pageInfo.hasNextPage && pageFailure?.cursor === runs.pageInfo.endCursor
			? pageFailure?.errors
			: null
	);

	onMount(() => {
		const interval = setInterval(() => {
			if (!pending) void refetch();
		}, 10_000);
		return () => clearInterval(interval);
	});

	onDestroy(() => {
		destroyed = true;
	});

	export async function refetch() {
		if (destroyed) return;
		if (active) {
			refreshRequested = true;
			await active;
		} else {
			await start('refresh');
		}
	}

	function start(operation: Operation) {
		pending = operation;
		active = run(operation, runsQuery);
		return active;
	}

	async function run(operation: Operation, query: JobRunsListStore) {
		try {
			if (operation === 'pagination') await loadPage(query);
			else await refreshRuns(query);

			while (!destroyed && refreshRequested) {
				refreshRequested = false;
				pending = 'refresh';
				await refreshRuns(runsQuery);
			}
		} finally {
			refreshRequested = false;
			pending = null;
			active = undefined;
		}
	}

	function isCurrent(query: JobRunsListStore) {
		return !destroyed && query === runsQuery;
	}

	async function refreshRuns(query: JobRunsListStore) {
		try {
			await query.fetch({ policy: 'NetworkOnly' });
			if (isCurrent(query)) loadError = null;
		} catch {
			if (isCurrent(query)) loadError = 'Could not refresh job runs.';
		}
	}

	function loadMore() {
		if (destroyed || pending || $runsQuery.fetching || !runs?.pageInfo.hasNextPage) return;
		void start('pagination');
	}

	async function loadPage(query: JobRunsListStore) {
		const cursor = runs?.pageInfo.endCursor ?? null;
		try {
			const result = await query.loadNextPage();
			if (!isCurrent(query)) return;

			const next = result.data?.team?.environment?.job?.runs.pageInfo;
			const accepted =
				result.source === 'network' &&
				next &&
				(next.hasNextPage === false ||
					(typeof next.endCursor === 'string' && next.endCursor !== cursor));
			if (accepted) {
				pageFailure = null;
				if (result.errors?.length) partialPageErrors = result.errors;
			} else {
				pageFailure = {
					cursor,
					errors: [{ message: 'Could not load more job runs.' }, ...(result.errors ?? [])]
				};
			}
		} catch {
			if (isCurrent(query)) {
				pageFailure = {
					cursor,
					errors: [{ message: 'The request to load more job runs failed.' }]
				};
			}
		}
	}
</script>

<Collection title="Job runs" count={runs?.pageInfo.totalCount} level="h2">
	{#if errors?.length}
		<div class="empty-state"><GraphErrors size="small" {errors} /></div>
	{/if}
	{#each runs?.edges ?? [] as { node } (node.id)}
		<JobRunListItem run={node} {jobPath} {ondelete} />
	{:else}
		{#if $runsQuery.fetching && !errors?.length}
			<div class="empty-state" role="status" aria-label="Loading job runs">
				<ShSpinner size="sm" />
			</div>
		{:else if !errors?.length}
			<ListItem>
				<span class="empty-state">No runs found</span>
			</ListItem>
		{/if}
	{/each}
</Collection>
{#if partialPageErrors || paginationErrors || runs?.pageInfo.hasNextPage}
	<div class="load-more">
		{#if partialPageErrors}
			<Alert variant="warning" size="small">
				Some job run data could not be loaded. Available results are shown.
				{#each new Set(partialPageErrors.map(({ message }) => message)) as message (message)}
					<div>{message}</div>
				{/each}
			</Alert>
		{/if}
		<GraphErrors size="small" errors={paginationErrors} />
		{#if runs?.pageInfo.hasNextPage}
			<Button
				variant="tertiary"
				size="small"
				onclick={loadMore}
				loading={pending === 'pagination'}
				disabled={pending !== null || $runsQuery.fetching}
			>
				{paginationErrors ? 'Retry loading runs' : 'Load more runs'}
			</Button>
		{/if}
	</div>
{/if}

<style>
	.empty-state {
		padding: var(--nais-space-16) var(--nais-space-24);
	}

	.load-more {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding-top: var(--nais-space-8);
	}
</style>
