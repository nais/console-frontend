<script lang="ts">
	import { FunnelIcon, PlusIcon } from '#lib/icons/index.js';
	import { Alert, BodyLong, Button } from '#lib/shadcn/ui/index.js';
	import CollapsibleSidebar from '#lib/ui/CollapsibleSidebar.svelte';
	import Collection from '#lib/ui/Collection.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import ListItem from '#lib/ui/ListItem.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import SurfaceCard from '#lib/ui/SurfaceCard.svelte';
	import { changeParams } from '#lib/utils/searchparams.js';
	import type { PageProps } from './$types';
	import { hasApproval } from './conditions';
	import GrantSubject from './GrantSubject.svelte';
	import GrantSubjectFilters from './GrantSubjectFilters.svelte';
	import { hasGrantFilters } from './grantSubjectFilters';
	import { customRolesPath } from './teamGrant';

	let { data }: PageProps = $props();
	let filtersOpen = $state(false);
	const { TeamAccessPermissions, TeamAccessGrantSubjects, UserInfo } = $derived(data);
	const caller = $derived($UserInfo.data?.me);
	const callerID = $derived(caller && 'id' in caller ? caller.id : undefined);
	const canRead = $derived(
		callerID &&
			$TeamAccessPermissions.data?.me.id === callerID &&
			$TeamAccessPermissions.variables?.team === data.teamSlug &&
			!$TeamAccessPermissions.fetching &&
			!$TeamAccessPermissions.errors?.length &&
			hasApproval($TeamAccessPermissions.data, 'iam.bindings.read')
	);
	const canManage = $derived(
		canRead && hasApproval($TeamAccessPermissions.data, 'iam.bindings.manage')
	);
	const canAssign = $derived(
		canManage || (canRead && hasApproval($TeamAccessPermissions.data, 'iam.bindings.manage_admins'))
	);
	const grantDetails = $derived(data.grantDetails);
	const subjects = $derived($TeamAccessGrantSubjects.data?.team.accessGrantSubjects);
	const filtered = $derived(hasGrantFilters(data.filters));
</script>

<GraphErrors errors={$TeamAccessPermissions.errors} />

{#if canRead && callerID}
	<BodyLong spacing>
		These grants were issued directly on this team. They do not show inherited or effective access.
	</BodyLong>
	<GraphErrors errors={$TeamAccessGrantSubjects.errors} />
	<GraphErrors errors={data.grantDetailErrors} />
	<div class="layout-two-column">
		<div>
			<Collection title="Team grant recipients" count={subjects?.pageInfo.totalCount}>
				{#snippet actions()}
					<Button as="a" href={customRolesPath(data.teamSlug)} variant="tertiary" size="small">
						Custom roles
					</Button>
					<Button
						as="a"
						href={canAssign ? `/team/${data.teamSlug}/settings/access_roles/assign` : undefined}
						disabled={!canAssign}
						variant="secondary"
						size="small"
						icon={PlusIcon}
					>
						Assign roles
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
										filters={data.filters}
										teamSlug={data.teamSlug}
										canEdit={!!(subject.audience ? canManage : canAssign)}
									/>
								</li>
							{/each}
						</ul>
					{/key}
				{:else if subjects}
					<ListItem>
						<BodyLong>
							{filtered
								? 'No recipients match these filters.'
								: 'No current grants have been issued on this team.'}
						</BodyLong>
					</ListItem>
				{/if}
			</Collection>
			{#if subjects}
				<Pagination
					page={subjects.pageInfo}
					fetching={$TeamAccessGrantSubjects.fetching}
					loaders={{
						loadPreviousPage: () =>
							changeParams({ after: '', before: subjects.pageInfo.startCursor ?? '' }),
						loadNextPage: () =>
							changeParams({ before: '', after: subjects.pageInfo.endCursor ?? '' })
					}}
				/>
			{/if}
		</div>
		<CollapsibleSidebar bind:open={filtersOpen}>
			<SurfaceCard title="Filters">
				<GrantSubjectFilters
					filters={data.filters}
					facets={subjects?.facets}
					roleSearch={data.roleSearch}
				/>
			</SurfaceCard>
		</CollapsibleSidebar>
	</div>
{:else}
	<Alert variant="warning">Access to this team's role assignments has not been approved.</Alert>
{/if}

<style>
	.subject-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
</style>
