<script lang="ts">
	import { PlusIcon } from '#lib/icons/index.js';
	import { Alert, BodyLong, Button } from '#lib/shadcn/ui/index.js';
	import Collection from '#lib/ui/Collection.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import ListItem from '#lib/ui/ListItem.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import { changeParams } from '#lib/utils/searchparams.js';
	import type { PageProps } from './$types';
	import { hasApproval } from './conditions';
	import GrantSubject from './GrantSubject.svelte';

	let { data }: PageProps = $props();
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
</script>

<GraphErrors errors={$TeamAccessPermissions.errors} />

{#if canRead && callerID}
	<BodyLong spacing>
		These grants were issued directly on this team. They do not show inherited or effective access.
	</BodyLong>
	<GraphErrors errors={$TeamAccessGrantSubjects.errors} />
	<GraphErrors errors={data.grantDetailErrors} />
	{#if subjects}
		<Collection title="Team grant recipients" count={subjects.pageInfo.totalCount}>
			{#snippet actions()}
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
			{/snippet}
			{#if subjects.nodes.length}
				{#key grantDetails}
					<ul class="subject-list" role="list">
						{#each subjects.nodes as subject (subject.id)}
							<li>
								<GrantSubject
									{subject}
									{grantDetails}
									teamSlug={data.teamSlug}
									canEdit={!!(subject.audience ? canManage : canAssign)}
								/>
							</li>
						{/each}
					</ul>
				{/key}
			{:else}
				<ListItem>
					<BodyLong>No current grants have been issued on this team.</BodyLong>
				</ListItem>
			{/if}
		</Collection>
		<Pagination
			page={subjects.pageInfo}
			fetching={$TeamAccessGrantSubjects.fetching}
			loaders={{
				loadPreviousPage: () =>
					changeParams({ after: '', before: subjects.pageInfo.startCursor ?? '' }),
				loadNextPage: () => changeParams({ before: '', after: subjects.pageInfo.endCursor ?? '' })
			}}
		/>
	{/if}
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
