<script lang="ts">
	import { Alert, Select, ShButton, ShSkeleton } from '#lib/shadcn/ui/index.js';
	import { pageSizes, type PageSize } from '#lib/utils/pageSize.js';

	import { ChevronLeftIcon, ChevronRightIcon } from '#lib/icons/index.js';

	interface Props {
		page:
			| {
					readonly hasNextPage: boolean;
					readonly hasPreviousPage: boolean;
					readonly pageStart: number;
					readonly pageEnd: number;
					readonly totalCount: number;
			  }
			| undefined;
		loaders: {
			loadNextPage: () => unknown;
			loadPreviousPage: () => unknown;
		};
		fetching?: boolean;
		pageSize?: {
			value: PageSize;
			onchange: (value: PageSize) => Promise<void>;
		};
	}

	let { page, loaders, fetching = false, pageSize }: Props = $props();
	let resizing = $state(false);
	let failed = $state(false);
	let selectRevision = $state(0);
	const busy = $derived(fetching || resizing);
	const showNavigation = $derived(busy || page?.hasPreviousPage || page?.hasNextPage);
	const previousDisabled = $derived(busy || !page?.hasPreviousPage);
	const nextDisabled = $derived(busy || !page?.hasNextPage);

	async function changeSize(value: unknown) {
		const size = pageSizes.find((size) => size === value);
		if (!pageSize || busy || size === undefined || size === pageSize.value) return;
		resizing = true;
		failed = false;
		try {
			await pageSize.onchange(size);
		} catch {
			failed = true;
			selectRevision += 1;
		} finally {
			resizing = false;
		}
	}
</script>

{#if failed}
	<Alert variant="error">Could not change the number of rows per page. Try again.</Alert>
{/if}
{#if pageSize || showNavigation}
	<div
		class="pagination"
		class:with-page-size={pageSize}
		aria-busy={busy}
		aria-label={busy ? 'Loading page' : undefined}
	>
		{#if pageSize}
			{#key selectRevision}
				<Select
					label="Rows per page"
					class="pagination-page-size"
					size="small"
					disabled={busy}
					bind:value={() => pageSize?.value, changeSize}
				>
					{#each pageSizes as size (size)}
						<option value={size}>{size}</option>
					{/each}
				</Select>
			{/key}
		{/if}
		{#if busy}
			<div class="fetching">
				<ShSkeleton width="12ch" height="var(--nais-space-20)" />
			</div>
		{:else if page && showNavigation}
			<span>
				<span class="active-range">
					{#if page.pageStart !== page.pageEnd}
						{page.pageStart}–{page.pageEnd}
					{:else}
						{page.pageStart}
					{/if}
				</span>
				of {page.totalCount}
			</span>
		{/if}

		{#if showNavigation}<span class="pagination-buttons">
				<ShButton
					size="icon-sm"
					variant="outline"
					aria-disabled={previousDisabled ? 'true' : undefined}
					onclick={() => {
						if (!previousDisabled) loaders.loadPreviousPage();
					}}
					ariaLabel="Previous page"
				>
					<ChevronLeftIcon aria-hidden="true" />
				</ShButton>
				<ShButton
					size="icon-sm"
					variant="outline"
					aria-disabled={nextDisabled ? 'true' : undefined}
					onclick={() => {
						if (!nextDisabled) loaders.loadNextPage();
					}}
					ariaLabel="Next page"
				>
					<ChevronRightIcon aria-hidden="true" />
				</ShButton>
			</span>{/if}
	</div>
{/if}

<style>
	.fetching {
		display: flex;
		justify-content: space-between;
		align-items: center;
		color: var(--muted-foreground);
		font-size: var(--sh-font-size-sm);
	}
	.pagination {
		display: flex;
		justify-content: flex-end;
		align-items: center;
		gap: var(--nais-space-14);
		color: var(--muted-foreground);
		padding: var(--nais-space-12) var(--nais-space-16);
		font-size: var(--sh-font-size-caption);
		font-variant-numeric: tabular-nums;

		.active-range {
			font-weight: 600;
			color: var(--foreground);
		}

		.pagination-buttons {
			display: flex;
			gap: var(--nais-space-4);
		}
	}
	.with-page-size {
		flex-wrap: wrap;
	}
	.pagination :global(.pagination-page-size) {
		flex-direction: row;
		align-items: center;
		gap: var(--nais-space-8);
	}
</style>
