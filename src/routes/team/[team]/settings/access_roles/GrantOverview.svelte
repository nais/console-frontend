<script lang="ts">
	import type { TeamAccessGrantSubjects$result } from '$houdini';
	import { FunnelIcon, PlusIcon } from '#lib/icons/index.js';
	import { BodyLong, Button } from '#lib/shadcn/ui/index.js';
	import CollapsibleSidebar from '#lib/ui/CollapsibleSidebar.svelte';
	import Collection from '#lib/ui/Collection.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import ListItem from '#lib/ui/ListItem.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import SurfaceCard from '#lib/ui/SurfaceCard.svelte';
	import { changeParams } from '#lib/utils/searchparams.js';
	import GrantSubject from './GrantSubject.svelte';
	import GrantSubjectFilters from './GrantSubjectFilters.svelte';
	import type { GrantDetails } from './grantDetails';
	import {
		hasGrantFilters,
		type GrantInheritance,
		type GrantSubjectFilters as Filters
	} from './grantSubjectFilters';
	import { accessRolesPath, customRolesPath } from './teamGrant';

	let {
		team,
		inheritance = 'TEAM_ONLY',
		canReadInherited = false,
		canManage,
		canAssign,
		subjects,
		fetching,
		errors,
		grantDetails,
		filters,
		roleSearch
	}: {
		team?: string;
		inheritance?: GrantInheritance;
		canReadInherited?: boolean;
		canManage: boolean;
		canAssign: boolean;
		subjects?: TeamAccessGrantSubjects$result['team']['accessGrantSubjects'];
		fetching: boolean;
		errors: { message: string }[];
		grantDetails: GrantDetails;
		filters: Filters;
		roleSearch: string;
	} = $props();
	let filtersOpen = $state(false);
	const filtered = $derived(hasGrantFilters(filters));
	const emptyMessage = $derived(
		filtered
			? 'No role assignments match these filters.'
			: inheritance === 'INHERITED_ONLY'
				? 'No role assignments are inherited from the tenant.'
				: inheritance === 'INCLUDE_INHERITED'
					? 'No team or inherited role assignments.'
					: `No roles are currently assigned ${team ? 'on this team' : 'at tenant scope'}.`
	);
</script>

<BodyLong spacing>
	{#if inheritance === 'TEAM_ONLY'}
		An access role is a set of permissions. Assignments {team ? 'on this team' : 'at tenant scope'}
		are grouped by who they’re assigned to. This list doesn’t show everyone’s effective access.
	{:else}
		{#if inheritance === 'INCLUDE_INHERITED'}
			Rows without the “Inherited from tenant” label show roles assigned on this team.
		{/if}
		Inherited assignments are read-only here. Resource conditions can limit where they apply. This list
		doesn’t show everyone’s effective access.
	{/if}
</BodyLong>
<GraphErrors {errors} />
<div class="layout-two-column">
	<div>
		<Collection title="Role assignments" count={subjects?.pageInfo.totalCount}>
			{#snippet actions()}
				<Button as="a" href={customRolesPath(team)} variant="tertiary" size="small">
					Custom roles
				</Button>
				<Button
					as="a"
					href={canAssign ? `${accessRolesPath(team)}/assign` : undefined}
					disabled={!canAssign}
					variant="secondary"
					size="small"
					icon={PlusIcon}
				>
					Assign role
				</Button>
				<button
					type="button"
					class="sidebar-toggle"
					aria-expanded={filtersOpen}
					onclick={() => (filtersOpen = !filtersOpen)}
				>
					<FunnelIcon aria-hidden="true" size="var(--sh-font-size-base)" />
					Filters
				</button>
			{/snippet}
			{#if subjects?.edges.length}
				{#key grantDetails}
					<ul class="subject-list" role="list">
						{#each subjects.edges as { node: subject } (subject.id)}
							<li>
								<GrantSubject
									{subject}
									{grantDetails}
									{filters}
									teamSlug={team}
									canEdit={subject.audience && team ? canManage : canAssign}
								/>
							</li>
						{/each}
					</ul>
				{/key}
			{:else if subjects}
				<ListItem>
					<BodyLong>{emptyMessage}</BodyLong>
				</ListItem>
			{/if}
		</Collection>
		{#if subjects}
			<Pagination
				page={subjects.pageInfo}
				{fetching}
				loaders={{
					loadPreviousPage: () =>
						changeParams({ after: '', before: subjects.pageInfo.startCursor ?? '' }),
					loadNextPage: () => changeParams({ before: '', after: subjects.pageInfo.endCursor ?? '' })
				}}
			/>
		{/if}
	</div>
	<CollapsibleSidebar bind:open={filtersOpen}>
		<SurfaceCard title="Filters">
			<GrantSubjectFilters
				{filters}
				facets={subjects?.facets}
				{roleSearch}
				tenant={!team}
				{inheritance}
				{canReadInherited}
			/>
		</SurfaceCard>
	</CollapsibleSidebar>
</div>

<style>
	.subject-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
</style>
