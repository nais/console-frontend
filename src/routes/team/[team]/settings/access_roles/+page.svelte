<script lang="ts">
	import {
		BranchingIcon,
		ChevronRightIcon,
		PlusIcon,
		RobotIcon,
		ShieldCheckmarkIcon,
		UserIcon
	} from '#lib/icons/index.js';
	import { Alert, BodyLong, Button, Tag } from '#lib/shadcn/ui/index.js';
	import Collection from '#lib/ui/Collection.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import IconLabel from '#lib/ui/IconLabel.svelte';
	import ListItem from '#lib/ui/ListItem.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import { changeParams } from '#lib/utils/searchparams.js';
	import type { PageProps } from './$types';
	import { hasApproval } from './conditions';
	import { grantPath } from './teamGrant';

	let { data }: PageProps = $props();
	const { TeamAccessPermissions, TeamAccessGrants, UserInfo } = $derived(data);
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
	const canAssign = $derived(
		canRead &&
			(hasApproval($TeamAccessPermissions.data, 'iam.bindings.manage') ||
				hasApproval($TeamAccessPermissions.data, 'iam.bindings.manage_admins'))
	);
	const grantDetails = $derived(data.grantDetails);
	const grants = $derived($TeamAccessGrants.data?.accessGrants);

	function recipientIdentity(
		recipient: PageProps['data']['grantDetails'][string] | null,
		repositoryName: string | null
	) {
		if (recipient?.__typename === 'User') {
			return {
				icon: UserIcon,
				label:
					recipient.name && recipient.name !== recipient.email
						? `${recipient.name} · ${recipient.email}`
						: recipient.email
			};
		}
		if (recipient?.__typename === 'ServiceAccount') {
			return { icon: RobotIcon, label: `${recipient.name} (service account)` };
		}
		if (repositoryName) return { icon: BranchingIcon, label: `${repositoryName} (repository)` };
		return { icon: ShieldCheckmarkIcon, label: 'Recipient unavailable' };
	}
</script>

<GraphErrors errors={$TeamAccessPermissions.errors} />

{#if canRead && callerID}
	<BodyLong spacing>
		These grants were issued directly on this team. They do not show inherited or effective access.
	</BodyLong>
	<GraphErrors errors={$TeamAccessGrants.errors} />
	<GraphErrors errors={data.grantDetailErrors} />
	{#if grants}
		<Collection title="Current team grants" count={grants.pageInfo.totalCount}>
			{#snippet actions()}
				<Button
					as="a"
					href={canAssign ? `/team/${data.teamSlug}/settings/access_roles/assign` : undefined}
					disabled={!canAssign}
					variant="secondary"
					size="small"
					icon={PlusIcon}>Assign roles</Button
				>
			{/snippet}
			{#if grants.nodes.length}
				<ul class="grant-list" role="list">
					{#each grants.nodes as grant (grant.id)}
						{const recipient = $derived(grant.recipientID ? grantDetails[grant.recipientID] : null)}
						{const role = $derived(grantDetails[grant.roleID])}
						{const identity = $derived(recipientIdentity(recipient, grant.repositoryName))}
						<li>
							<ListItem href={grantPath(data.teamSlug, grant.id)}>
								<div class="grant-row">
									<IconLabel
										label={role?.__typename === 'AccessRole' ? role.name : 'Role unavailable'}
										icon={identity.icon}
										description={identity.label}
										size="large"
										as="h3"
									/>
									{#if grant.condition || grant.expiresAt || grant.managed}
										<div class="grant-indicators">
											{#if grant.condition}<Tag size="small" variant="info">Conditional</Tag>{/if}
											{#if grant.expiresAt}<Tag size="small">Expires</Tag>{/if}
											{#if grant.managed}<Tag size="small">Managed</Tag>{/if}
										</div>
									{/if}
									{#if !grant.condition && !grant.expiresAt}
										<span class="sr-only">No restrictions</span>
									{/if}
									<span class="grant-chevron"
										><ChevronRightIcon size="1em" aria-hidden="true" /></span
									>
								</div>
							</ListItem>
						</li>
					{/each}
				</ul>
			{:else}
				<ListItem>
					<BodyLong>No current grants have been issued on this team.</BodyLong>
				</ListItem>
			{/if}
		</Collection>
		<Pagination
			page={grants.pageInfo}
			fetching={$TeamAccessGrants.fetching}
			loaders={{
				loadPreviousPage: () =>
					changeParams({ after: '', before: grants.pageInfo.startCursor ?? '' }),
				loadNextPage: () => changeParams({ before: '', after: grants.pageInfo.endCursor ?? '' })
			}}
		/>
	{/if}
{:else}
	<Alert variant="warning">Access to this team's role assignments has not been approved.</Alert>
{/if}

<style>
	.grant-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.grant-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto auto;
		align-items: center;
		gap: var(--nais-space-8) var(--nais-space-12);
		overflow-wrap: anywhere;
	}
	.grant-indicators {
		grid-column: 2;
		display: flex;
		flex-wrap: wrap;
		gap: var(--nais-space-4);
	}
	.grant-chevron {
		grid-column: 3;
		grid-row: 1;
		display: flex;
		color: var(--muted-foreground);
		font-size: var(--sh-font-size-base);
	}
	@container (max-width: 500px) {
		.grant-row {
			grid-template-columns: minmax(0, 1fr) auto;
		}
		.grant-indicators {
			grid-column: 1;
			grid-row: 2;
		}
		.grant-chevron {
			grid-column: 2;
		}
	}
</style>
