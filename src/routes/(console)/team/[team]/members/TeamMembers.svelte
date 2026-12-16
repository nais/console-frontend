<script lang="ts">
	import TeamActivityCard from '#lib/domain/activity/TeamActivityCard.svelte';
	import { FunnelIcon, PencilIcon, PlusIcon, TrashIcon } from '#lib/icons/index.js';
	import { BodyShort, Button, Modal } from '#lib/shadcn/ui/index.js';
	import CollapsibleSidebar from '#lib/ui/CollapsibleSidebar.svelte';
	import Collection from '#lib/ui/Collection.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import ListFilters from '#lib/ui/ListFilters.svelte';
	import ListItem from '#lib/ui/ListItem.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import SurfaceCard from '#lib/ui/SurfaceCard.svelte';
	import { changeParams } from '#lib/utils/searchparams.js';
	import { navigating, page } from '$app/state';
	import { ActivityLogActivityType, graphql, OrderDirection, TeamMemberOrderField } from '$houdini';
	import { onDestroy, untrack } from 'svelte';
	import type { PageProps } from './$types';
	import AddMember from './AddMember.svelte';
	import EditMember from './EditMember.svelte';

	interface Props {
		data: PageProps['data'];
		filtersOpen: boolean;
		onchanged: (successMessage: string) => Promise<void>;
	}

	let { data, filtersOpen = $bindable(), onchanged }: Props = $props();
	const teamSlug = untrack(() => data.teamSlug);
	let { Members, UserInfo, viewerIsOwner } = $derived(data);
	let team = $derived($Members.data?.team);
	let memberConnection = $derived(
		!$Members.fetching && !$Members.partial && !$Members.errors?.length && team?.slug === teamSlug
			? team.members
			: undefined
	);

	const deleteTeamMember = graphql(`
		mutation DeleteTeamMember($input: RemoveTeamMemberInput!) {
			removeTeamMember(input: $input) {
				team {
					slug
				}
			}
		}
	`);

	let destroyed = false;
	onDestroy(() => (destroyed = true));
	const isCurrentTeam = () => !destroyed && data.teamSlug === teamSlug;

	let addMemberOpen = $state(false);
	let editUser = $state.raw<{ email: string } | null>(null);
	let deleteUser = $state.raw<{ email: string; name: string } | null>(null);
	let deleteUserOpen = $state(false);
	let deleting = $state(false);
	let deleteErrors = $state<{ message: string }[]>([]);

	async function refreshCurrentList(successMessage: string) {
		let completion = navigating.complete;
		while (completion && isCurrentTeam() && !navigating.willUnload) {
			await Promise.allSettled([completion]);
			if (navigating.complete === completion) break;
			completion = navigating.complete;
		}
		if (isCurrentTeam() && !navigating.willUnload) await onchanged(successMessage);
	}

	async function removeMember() {
		const target = deleteUser;
		if (!target || deleting || !isCurrentTeam()) return;
		const isCurrentRemoval = () => isCurrentTeam() && deleteUser === target;
		deleting = true;
		deleteErrors = [];
		try {
			const result = await deleteTeamMember.mutate({
				input: { teamSlug, userEmail: target.email }
			});
			if (!isCurrentRemoval()) return;
			if (result.errors?.length) {
				deleteErrors = result.errors;
				return;
			}
			if (result.data?.removeTeamMember?.team?.slug !== teamSlug) {
				deleteErrors = [{ message: 'The API did not confirm the member removal.' }];
				return;
			}
		} catch (error) {
			if (isCurrentRemoval()) {
				console.error('Unable to remove team member:', error);
				deleteErrors = [{ message: 'Unable to remove the member. Try again.' }];
			}
			return;
		} finally {
			if (isCurrentRemoval()) deleting = false;
		}
		deleteUserOpen = false;
		await refreshCurrentList('The member was removed');
	}

	let canEdit = $derived(
		viewerIsOwner === true ||
			($UserInfo.data?.me.__typename == 'User' && $UserInfo.data?.me.isAdmin)
	);

	type TeamMemberOrderFieldOptions =
		(typeof TeamMemberOrderField)[keyof typeof TeamMemberOrderField];
	type OrderDirectionOptions = (typeof OrderDirection)[keyof typeof OrderDirection];

	const sortFields: { value: TeamMemberOrderFieldOptions; label: string }[] = [
		{ value: TeamMemberOrderField.NAME, label: 'Name' },
		{ value: TeamMemberOrderField.EMAIL, label: 'Email' },
		{ value: TeamMemberOrderField.ROLE, label: 'Role' }
	];

	const currentSortField: TeamMemberOrderFieldOptions = $derived(
		(Object.values(TeamMemberOrderField).find((f) =>
			page.url.searchParams.get('sort')?.startsWith(f)
		) as TeamMemberOrderFieldOptions | undefined) ?? TeamMemberOrderField.NAME
	);

	const currentSortDirection: OrderDirectionOptions = $derived(
		(Object.values(OrderDirection).find((d) => page.url.searchParams.get('sort')?.endsWith(d)) as
			OrderDirectionOptions | undefined) ?? OrderDirection.ASC
	);

	function setSort(field: TeamMemberOrderFieldOptions) {
		const direction =
			field === currentSortField
				? currentSortDirection === OrderDirection.ASC
					? OrderDirection.DESC
					: OrderDirection.ASC
				: OrderDirection.ASC;
		changeParams({ sort: `${field}-${direction}`, after: '', before: '' });
	}

	let after = $derived($Members.variables?.after ?? '');
	let before = $derived($Members.variables?.before ?? '');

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

{#if team}
	<div class="layout-two-column">
		<div>
			<Collection title="Members" count={$Members.data?.team.members.pageInfo.totalCount}>
				{#snippet actions()}
					{#if canEdit}
						<Button
							variant="secondary"
							size="small"
							onclick={() => (addMemberOpen = true)}
							icon={PlusIcon}
						>
							Add member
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
				{#if $Members.data?.team.members.edges}
					{#each $Members.data?.team.members.edges as edge (edge.node.user.id + edge.node.role)}
						<ListItem interactive>
							<div class="item">
								<div>
									<BodyShort size="small">
										{edge.node.user.name}
									</BodyShort>
									<BodyShort size="small">
										<span style="color: var(--muted-foreground);">{edge.node.user.email}</span>
									</BodyShort>
								</div>

								<div class="role-and-buttons">
									<div class="role">
										<BodyShort size="small">{edge.node.role}</BodyShort>
									</div>
									{#if canEdit}
										<div>
											<Button
												aria-label="Edit member"
												size="small"
												variant="tertiary"
												onclick={() => {
													editUser = { email: edge.node.user.email };
												}}
												icon={PencilIcon}
											/>
											<Button
												aria-label="Delete member"
												size="small"
												variant="tertiary-neutral"
												onclick={() => {
													if (deleting) return;
													deleteUser = {
														email: edge.node.user.email,
														name: edge.node.user.name
													};
													deleteErrors = [];
													deleteUserOpen = true;
												}}
											>
												{#snippet icon()}
													<TrashIcon style="color:var(--destructive)!important" />
												{/snippet}
											</Button>
										</div>
									{/if}
								</div>
							</div>
						</ListItem>
					{/each}
				{/if}
			</Collection>
			<Pagination
				page={$Members.data?.team.members.pageInfo}
				loaders={{
					loadPreviousPage: () => {
						changeQuery({
							before: $Members.data?.team.members.pageInfo.startCursor ?? '',
							after: ''
						});
					},
					loadNextPage: () => {
						changeQuery({
							after: $Members.data?.team.members.pageInfo.endCursor ?? '',
							before: ''
						});
					}
				}}
			/>
		</div>
		<CollapsibleSidebar bind:open={filtersOpen}>
			<SurfaceCard title="Filters">
				<ListFilters
					{sortFields}
					{currentSortField}
					{currentSortDirection}
					onSort={(field) => setSort(field as TeamMemberOrderFieldOptions)}
				/>
			</SurfaceCard>
			{#snippet extras()}
				<TeamActivityCard
					teamSlug={team.slug}
					viewAllHref="/team/{team.slug}/activity-log"
					filter={{
						activityTypes: [
							ActivityLogActivityType.TEAM_MEMBER_REMOVED,
							ActivityLogActivityType.TEAM_MEMBER_ADDED,
							ActivityLogActivityType.TEAM_MEMBER_SET_ROLE
						]
					}}
				/>
			{/snippet}
		</CollapsibleSidebar>
	</div>
	{#if addMemberOpen && canEdit}
		<AddMember
			bind:open={addMemberOpen}
			team={teamSlug}
			{memberConnection}
			oncreated={() => void refreshCurrentList('The member was added')}
		/>
	{/if}
	{#if editUser}
		{#key editUser}
			{const target = untrack(() => editUser!)}
			<EditMember
				team={teamSlug}
				email={target.email}
				onupdated={() => {
					if (!isCurrentTeam() || editUser !== target) return;
					editUser = null;
					void refreshCurrentList('The member role was updated');
				}}
				onclosed={() => {
					if (editUser === target) editUser = null;
				}}
			/>
		{/key}
	{/if}
	{#if deleteUser && deleteUserOpen}
		<Modal bind:open={deleteUserOpen} header="Delete Member" onBeforeClose={() => !deleting}>
			<GraphErrors errors={deleteErrors} />
			Are you sure you want to remove <b>{deleteUser.name}</b> from this team?
			{#snippet footer()}
				<Button variant="danger" loading={deleting} onclick={removeMember}>Delete</Button>
				<Button variant="tertiary" disabled={deleting} onclick={() => (deleteUserOpen = false)}>
					Cancel
				</Button>
			{/snippet}
		</Modal>
	{/if}
{/if}

<style>
	.item {
		display: grid;
		grid-template-columns: 1fr 174px;
		gap: var(--nais-space-8);
	}
	.role-and-buttons {
		display: flex;
		flex-direction: row;
		justify-content: space-between;
		align-items: center;
		width: 174px;
	}
	.role {
		color: var(--muted-foreground);
		text-transform: lowercase;
	}
	.role::first-letter {
		text-transform: uppercase;
	}

	@media (max-width: 767px), (max-height: 500px) {
		.item {
			grid-template-columns: 1fr;
		}

		.role-and-buttons {
			width: 100%;
		}
	}
</style>
