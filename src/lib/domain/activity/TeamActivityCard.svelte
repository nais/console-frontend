<script lang="ts">
	import { cache, graphql, type TeamActivityCard$result } from '$houdini';
	import { ShButton, ShSpinner } from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import SurfaceCard from '#lib/ui/SurfaceCard.svelte';

	import type { ActivityLogFilter } from '$houdini/graphql/inputs';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import ActivityTimeline from './ActivityTimeline.svelte';

	interface Props {
		teamSlug: string;
		filter?: ActivityLogFilter;
		viewAllHref: string;
		title?: string;
	}

	let { teamSlug, filter, viewAllHref, title = 'Activity' }: Props = $props();

	const viewAllLink = $derived.by(() => {
		const params = new SvelteURLSearchParams();
		if (filter?.activityTypes?.length) {
			params.set('activityTypes', filter.activityTypes.join(','));
		}
		if (filter?.resourceTypes?.length) {
			params.set('resourceTypes', filter.resourceTypes.join(','));
		}
		if (filter?.environments?.length) {
			params.set('environments', filter.environments.join(','));
		}
		const qs = params.toString();
		return qs ? `${viewAllHref}?${qs}` : viewAllHref;
	});

	const first = 5;

	function createActivityQuery() {
		return graphql(`
			query TeamActivityCard(
				$teamSlug: Slug!
				$first: Int!
				$after: Cursor
				$filter: ActivityLogFilter
			) {
				team(slug: $teamSlug) {
					activityLog(first: $first, after: $after, filter: $filter) {
						pageInfo {
							endCursor
							hasNextPage
						}
						edges {
							node {
								id
								...ActivityLogEntryFragment
							}
						}
					}
				}
			}
		`);
	}

	type Activity = TeamActivityCard$result['team']['activityLog'];
	type RequestScope = {
		teamSlug: string;
		filter: ActivityLogFilter | undefined;
		controller: AbortController;
	};

	let scope = $state.raw<RequestScope>();
	let activity = $state.raw<Activity>();
	let errors = $state.raw<{ message: string }[]>([]);
	let loadingMore = $state(false);

	function isCurrent(request: RequestScope) {
		return (
			request === scope &&
			request.teamSlug === teamSlug &&
			request.filter === filter &&
			!request.controller.signal.aborted
		);
	}

	const current = $derived(scope !== undefined && isCurrent(scope));

	$effect(() => {
		const request: RequestScope = {
			teamSlug,
			filter,
			controller: new AbortController()
		};
		scope = request;
		activity = undefined;
		void loadPage(request, null);
		return () => request.controller.abort();
	});

	async function loadPage(request: RequestScope, after: string | null) {
		const message =
			after === null
				? 'Could not load activity.'
				: 'Could not load more activity. Select Load more to try again.';
		errors = [];
		loadingMore = after !== null;

		let unsubscribe: (() => void) | undefined;
		try {
			const query = createActivityQuery();
			unsubscribe = query.subscribe(() => {});
			const variables = { teamSlug: request.teamSlug, filter: request.filter, first, after };
			const result = await query.fetch({
				variables,
				policy: 'NoCache',
				fetch: (input, init) =>
					fetch(input, {
						...init,
						signal: init?.signal
							? AbortSignal.any([init.signal, request.controller.signal])
							: request.controller.signal
					})
			});
			if (!isCurrent(request)) return;
			if (result.errors?.length) {
				errors = [{ message }, ...result.errors];
				return;
			}

			const data = result.data;
			const page = data?.team?.activityLog;
			if (
				!data ||
				!page ||
				(page.pageInfo.hasNextPage &&
					(!page.pageInfo.endCursor || page.pageInfo.endCursor === after))
			) {
				throw new Error('Activity response is missing a valid page.');
			}

			cache.write({ query, variables, data });
			const accepted = cache.read({ query, variables }).data?.team.activityLog;
			if (!accepted) throw new Error('Unable to read the accepted activity page.');

			const previousEdges = after === null ? [] : (activity?.edges ?? []);
			const edges = new Map(
				[...previousEdges, ...accepted.edges].map((edge) => [edge.node.id, edge])
			);
			activity = { ...accepted, edges: [...edges.values()] };
		} catch (error) {
			if (isCurrent(request)) {
				console.error(message, error);
				errors = [{ message }];
			}
		} finally {
			if (isCurrent(request)) loadingMore = false;
			unsubscribe?.();
		}
	}

	function retry() {
		if (!scope || !isCurrent(scope) || activity || !errors.length) return;
		void loadPage(scope, null);
	}

	function loadMore() {
		const page = activity?.pageInfo;
		if (!scope || !isCurrent(scope) || loadingMore || !page?.hasNextPage || !page.endCursor) return;
		void loadPage(scope, page.endCursor);
	}

	const entries = $derived(activity?.edges.map((edge) => edge.node) ?? []);
</script>

<SurfaceCard {title}>
	{#snippet headerAside()}
		<a class="view-all" href={viewAllLink}>View all</a>
	{/snippet}

	{#if !current || (!activity && errors.length === 0)}
		<div class="loader" role="status" aria-label="Loading activity">
			<ShSpinner size="lg" />
		</div>
	{:else if !activity}
		<GraphErrors {errors} size="small" />
		<ShButton variant="outline" size="sm" onclick={retry}>Try again</ShButton>
	{:else}
		<ActivityTimeline
			{entries}
			hasNextPage={activity.pageInfo.hasNextPage}
			loading={loadingMore}
			{loadMore}
		/>
		{#if errors.length}
			<div class="pagination-error">
				<GraphErrors {errors} size="small" />
			</div>
		{/if}
	{/if}
</SurfaceCard>

<style>
	.view-all {
		font-size: var(--sh-font-size-xs);
		font-weight: var(--sh-font-weight-medium);
		color: var(--muted-foreground);
		text-decoration: none;
	}

	.view-all:hover {
		color: var(--foreground);
		text-decoration: underline;
	}

	.loader {
		display: flex;
		justify-content: center;
		align-items: center;
		min-width: 100%;
		min-height: calc(5 * var(--nais-space-40));
	}

	.pagination-error {
		margin-top: var(--nais-space-8);
	}
</style>
