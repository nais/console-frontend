<script lang="ts">
	import TeamActivityCard from '#lib/domain/activity/TeamActivityCard.svelte';
	import GitHubIcon from '#lib/icons/GitHubIcon.svelte';
	import { FunnelIcon, PlusIcon, TrashIcon } from '#lib/icons/index.js';
	import { Alert, Button, Detail, Modal, TextField } from '#lib/shadcn/ui/index.js';
	import CollapsibleSidebar from '#lib/ui/CollapsibleSidebar.svelte';
	import Collection from '#lib/ui/Collection.svelte';
	import ExternalLink from '#lib/ui/ExternalLink.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import ListFilters from '#lib/ui/ListFilters.svelte';
	import ListItem from '#lib/ui/ListItem.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import SurfaceCard from '#lib/ui/SurfaceCard.svelte';
	import { changeParams } from '#lib/utils/searchparams.js';
	import { page } from '$app/state';
	import { ActivityLogActivityType, graphql, OrderDirection, RepositoryOrderField } from '$houdini';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let filtersOpen = $state(false);
	let { Repositories, teamSlug, viewerIsMember } = $derived(data);

	type RepositoryOrderFieldOptions =
		(typeof RepositoryOrderField)[keyof typeof RepositoryOrderField];
	type OrderDirectionOptions = (typeof OrderDirection)[keyof typeof OrderDirection];

	const sortFields: { value: RepositoryOrderFieldOptions; label: string }[] = [
		{ value: RepositoryOrderField.NAME, label: 'Name' }
	];

	const currentSortField: RepositoryOrderFieldOptions = $derived(
		(Object.values(RepositoryOrderField).find((f) =>
			page.url.searchParams.get('sort')?.startsWith(f)
		) as RepositoryOrderFieldOptions | undefined) ?? RepositoryOrderField.NAME
	);

	const currentSortDirection: OrderDirectionOptions = $derived(
		(Object.values(OrderDirection).find((d) => page.url.searchParams.get('sort')?.endsWith(d)) as
			OrderDirectionOptions | undefined) ?? OrderDirection.ASC
	);

	function setSort(field: RepositoryOrderFieldOptions) {
		const direction =
			field === currentSortField
				? currentSortDirection === OrderDirection.ASC
					? OrderDirection.DESC
					: OrderDirection.ASC
				: OrderDirection.ASC;
		changeParams({ sort: `${field}-${direction}`, after: '', before: '' });
	}

	const addRepositoryMutation = graphql(`
		mutation AddRepository($repository: String!, $team: Slug!) {
			addRepositoryToTeam(input: { repositoryName: $repository, teamSlug: $team }) {
				repository {
					name
				}
			}
		}
	`);

	const removeRepositoryMutation = graphql(`
		mutation RemoveRepository($repository: String!, $team: Slug!) {
			removeRepositoryFromTeam(input: { repositoryName: $repository, teamSlug: $team }) {
				success
			}
		}
	`);

	let mutation = $derived.by(() => {
		const state = $state<{
			team: string;
			pending: boolean;
			addErrors: { message: string }[];
			removeErrors: { message: string }[];
			addModalOpen: boolean;
			repoName: string;
			inputError: boolean;
		}>({
			team: teamSlug,
			pending: false,
			addErrors: [],
			removeErrors: [],
			addModalOpen: false,
			repoName: '',
			inputError: false
		});
		return state;
	});
	let pending = $derived(mutation.pending);
	let repositoryChange = $state.raw<{
		store: typeof Repositories;
		action: 'added' | 'removed';
		repository: string;
		refresh: 'pending' | 'succeeded' | 'failed';
	} | null>(null);
	let outcome = $derived(repositoryChange?.store === Repositories ? repositoryChange : null);

	$effect(() => {
		if (outcome?.refresh !== 'succeeded') return;
		const timeout = setTimeout(() => (repositoryChange = null), 10000);
		return () => clearTimeout(timeout);
	});

	function startRepositoryChange(state: typeof mutation) {
		state.pending = true;
		state.addErrors = [];
		state.removeErrors = [];
		repositoryChange = null;
	}

	async function refreshAfterChange(
		state: typeof mutation,
		action: 'added' | 'removed',
		repository: string
	) {
		if (state !== mutation) return;
		const store = Repositories;
		const change = { store, action, repository };
		repositoryChange = { ...change, refresh: 'pending' };
		try {
			const result = await store.fetch({
				policy: 'NetworkOnly',
				variables: { ...$Repositories.variables! }
			});
			if (!result.errors?.length && result.data?.team) {
				if (state === mutation) repositoryChange = { ...change, refresh: 'succeeded' };
				return;
			}
		} catch (error) {
			console.error('Unable to refresh team repositories after a change:', error);
		}
		if (state === mutation) repositoryChange = { ...change, refresh: 'failed' };
	}

	async function removeRepository(team: string, repository: string) {
		const state = mutation;
		if (state.pending || team !== state.team) return;
		startRepositoryChange(state);
		try {
			const result = await removeRepositoryMutation.mutate({ repository, team });
			if (result.errors?.length) {
				state.removeErrors = result.errors;
				return;
			}
			if (result.data?.removeRepositoryFromTeam?.success !== true) {
				state.removeErrors = [{ message: 'The API did not confirm the repository removal.' }];
				return;
			}
			await refreshAfterChange(state, 'removed', repository);
		} catch (error) {
			console.error('Unable to remove team repository:', error);
			state.removeErrors = [{ message: 'Unable to remove the repository. Try again.' }];
		} finally {
			state.pending = false;
		}
	}

	const validateRepo = (input: string) => {
		const pattern = /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9._-]+$/;
		return pattern.test(input);
	};

	async function handleSubmit() {
		const state = mutation;
		if (state.pending) return;
		if (!validateRepo(state.repoName)) {
			state.inputError = true;
			return;
		}
		state.inputError = false;
		startRepositoryChange(state);
		const repository = state.repoName;
		try {
			const result = await addRepositoryMutation.mutate({ repository, team: state.team });
			if (result.errors?.length) {
				state.addErrors = result.errors;
				return;
			}
			if (!result.data?.addRepositoryToTeam?.repository) {
				state.addErrors = [{ message: 'The API did not confirm the repository addition.' }];
				return;
			}
			state.repoName = '';
			state.addModalOpen = false;
			await refreshAfterChange(state, 'added', repository);
		} catch (error) {
			console.error('Unable to add team repository:', error);
			state.addErrors = [{ message: 'Unable to add the repository. Try again.' }];
		} finally {
			state.pending = false;
		}
	}

	let currentFilter = $derived($Repositories.variables?.filter?.name ?? '');
	let filter = $state(page.url.searchParams.get('filter') ?? '');
	let after: string = $derived($Repositories.variables?.after ?? '');
	let before: string = $derived($Repositories.variables?.before ?? '');

	const changeQuery = (
		params: {
			after?: string;
			before?: string;
			newFilter?: string;
		} = {}
	) => {
		changeParams({
			before: params.before ?? before,
			after: params.after ?? after,
			filter: params.newFilter ?? currentFilter
		});
	};

	const errorMessage = `Invalid input`;

	const onRepositoryNameInput = () => {
		mutation.inputError = false;
		mutation.addErrors = [];
	};
</script>

{#if !outcome || outcome.refresh === 'succeeded'}
	<GraphErrors errors={$Repositories.errors} />
{/if}
<GraphErrors errors={mutation.removeErrors} />
{#if outcome}
	<div style="margin-bottom: var(--spacing-layout)">
		<Alert
			variant={outcome.refresh === 'failed' ? 'warning' : 'success'}
			size="small"
			fullWidth={true}
		>
			Repository <code>{outcome.repository}</code>
			{outcome.action} successfully{outcome.refresh === 'failed'
				? ', but the repository list could not be refreshed. Reload the page to see the current list.'
				: '.'}
			{#if outcome.refresh !== 'failed' && outcome.action === 'added'}
				It might take a couple of minutes before the repository is authorized.
			{/if}
		</Alert>
	</div>
{/if}

{#if $Repositories.data}
	<div class="layout-two-column">
		<div>
			{#if $Repositories.data.team}
				{const team = $derived($Repositories.data.team)}

				<Collection title="Repositories" count={team.repositories.pageInfo.totalCount}>
					{#snippet actions()}
						{#if viewerIsMember}
							<Button
								variant="secondary"
								size="small"
								disabled={pending}
								onclick={() => {
									mutation.addErrors = [];
									mutation.inputError = false;
									mutation.addModalOpen = true;
								}}
								icon={PlusIcon}
							>
								Add Repository
							</Button>
						{/if}
						<button
							type="button"
							class="sidebar-toggle"
							aria-expanded={filtersOpen}
							onclick={() => (filtersOpen = !filtersOpen)}
						>
							<FunnelIcon aria-hidden="true" style="font-size: var(--sh-font-size-base)" />
							Filters
						</button>
					{/snippet}
					{#each team.repositories.edges as { node: repo } (repo.id)}
						<ListItem interactive>
							<div class="repo-row">
								<div class="repo-name">
									<GitHubIcon />
									<ExternalLink href="https://github.com/{repo.name}">{repo.name}</ExternalLink>
								</div>
								{#if viewerIsMember}
									<div class="right">
										<Button
											variant="tertiary-neutral"
											size="xsmall"
											disabled={pending}
											onclick={() => removeRepository(repo.team.slug, repo.name)}
											aria-label="Remove repository"
											title="Remove repository"
										>
											{#snippet icon()}
												<TrashIcon style="color: var(--destructive);" />
											{/snippet}
										</Button>
									</div>
								{/if}
							</div>
						</ListItem>
					{/each}
				</Collection>
				<Pagination
					page={team.repositories.pageInfo}
					loaders={{
						loadPreviousPage: () =>
							changeQuery({
								after: '',
								before: team.repositories.pageInfo.startCursor ?? ''
							}),
						loadNextPage: () =>
							changeQuery({ before: '', after: team.repositories.pageInfo.endCursor ?? '' })
					}}
				/>
			{/if}
		</div>
		<CollapsibleSidebar bind:open={filtersOpen}>
			<SurfaceCard title="Filters">
				<ListFilters
					{filter}
					searchPlaceholder="Filter by name"
					searchLabel="Filter repositories"
					{sortFields}
					{currentSortField}
					{currentSortDirection}
					onFilterInput={(v) => (filter = v)}
					onFilterSubmit={() => changeQuery({ newFilter: filter })}
					onFilterClear={() => {
						filter = '';
						changeQuery({ newFilter: '' });
					}}
					onSort={(field) => setSort(field as RepositoryOrderFieldOptions)}
				/>
			</SurfaceCard>
			{#snippet extras()}
				<TeamActivityCard
					{teamSlug}
					viewAllHref="/team/{teamSlug}/activity-log"
					filter={{
						activityTypes: [
							ActivityLogActivityType.REPOSITORY_ADDED,
							ActivityLogActivityType.REPOSITORY_REMOVED
						]
					}}
				/>
			{/snippet}
		</CollapsibleSidebar>
	</div>

	<Modal
		bind:open={mutation.addModalOpen}
		width="small"
		header="Add Repository"
		closeButton={!pending}
		onBeforeClose={() => !pending}
	>
		<Detail spacing>
			Adding a repository will grant it access to deployment actions on behalf of the team.
		</Detail>
		<form
			onsubmit={(e: SubmitEvent) => {
				e.preventDefault();
				handleSubmit();
			}}
		>
			<GraphErrors errors={mutation.addErrors} />
			<TextField
				size="small"
				type="text"
				id="repositoryName"
				bind:value={mutation.repoName}
				readonly={pending}
				oninput={onRepositoryNameInput}
				error={mutation.inputError ? errorMessage : undefined}
			>
				{#snippet label()}
					Repository name
				{/snippet}
				{#snippet description()}
					Format: &lt;organization&gt;/&lt;repository&gt;
				{/snippet}
			</TextField>
			<div class="modal-actions">
				<Button
					size="small"
					variant="primary"
					type="submit"
					icon={PlusIcon}
					aria-label="Add"
					loading={pending && mutation.addModalOpen}
				>
					Add
				</Button>
				<Button
					size="small"
					variant="tertiary"
					disabled={pending}
					onclick={() => (mutation.addModalOpen = false)}
				>
					Cancel
				</Button>
			</div>
		</form>
	</Modal>
{/if}

<style>
	.right {
		display: flex;
		gap: var(--nais-space-6);
		align-items: center;
	}

	.repo-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: 100%;
		gap: var(--nais-space-8);
	}

	.repo-name {
		display: flex;
		align-items: center;
		gap: var(--nais-space-6);
	}

	.modal-actions {
		display: flex;
		gap: var(--nais-space-8);
		margin-top: var(--nais-space-16);
	}

	code {
		font-size: var(--sh-font-size-base);
	}
</style>
