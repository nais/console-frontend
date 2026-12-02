<script lang="ts">
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import Time from '#lib/ui/Time.svelte';
	import {
		Alert,
		BodyShort,
		Button,
		Heading,
		Table,
		Tbody,
		Td,
		Th,
		Thead,
		Tr
	} from '#lib/shadcn/ui/index.js';
	import { changeParams } from '#lib/utils/searchparams.js';
	import type { PageProps } from './$types';
	import { hasApproval } from './conditions';
	import { PlusIcon } from '#lib/icons/index.js';

	let { data }: PageProps = $props();
	const { TeamAccessPermissions, TeamAccessGrants, UserInfo } = $derived(data);
	const uid = $props.id();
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
</script>

<GraphErrors errors={$TeamAccessPermissions.errors} />

{#if canRead && callerID}
	<div class="access-page">
		<div class="detail-actions">
			<Button
				as="a"
				href={canAssign ? `/team/${data.teamSlug}/settings/access_roles/assign` : undefined}
				disabled={!canAssign}
				icon={PlusIcon}>Assign roles</Button
			>
		</div>
		<section aria-labelledby={`${uid}-grants`} class="access-section">
			<Heading as="h2" size="small" id={`${uid}-grants`}>Current team grants</Heading>
			<BodyShort>
				These grants were issued directly on this team. They do not show inherited or effective
				access.
			</BodyShort>
			<GraphErrors errors={$TeamAccessGrants.errors} />
			<GraphErrors errors={data.grantDetailErrors} />
			{#if $TeamAccessGrants.data}
				{const grants = $derived($TeamAccessGrants.data.accessGrants)}
				{#if grants.pageInfo.totalCount === 0}
					<BodyShort>No current grants have been issued on this team.</BodyShort>
				{:else}
					<div class="table-scroll">
						<Table>
							<Thead>
								<Tr>
									<Th>Recipient</Th>
									<Th>Role</Th>
									<Th>Condition</Th>
									<Th>Expires</Th>
								</Tr>
							</Thead>
							<Tbody>
								{#each grants.nodes as grant (grant.id)}
									{const recipient = $derived(
										grant.recipientID ? grantDetails[grant.recipientID] : null
									)}
									{const role = $derived(grantDetails[grant.roleID])}
									<Tr>
										<Td>
											{#if recipient?.__typename === 'User'}
												{recipient.name}<br />{recipient.email}
											{:else if recipient?.__typename === 'ServiceAccount'}
												{recipient.name} (service account)
											{:else if grant.repositoryName}
												{grant.repositoryName} (repository)
											{:else}
												Recipient unavailable
											{/if}
										</Td>
										<Td>
											{role?.__typename === 'AccessRole' ? role.name : 'Role unavailable'}
											{#if grant.managed}<br />Managed grant{/if}
										</Td>
										<Td><code class="condition">{grant.condition ?? 'No condition'}</code></Td>
										<Td
											>{#if grant.expiresAt}<Time time={grant.expiresAt} />{:else}No expiry{/if}</Td
										>
									</Tr>
								{/each}
							</Tbody>
						</Table>
					</div>
					<Pagination
						page={grants.pageInfo}
						loaders={{
							loadPreviousPage: () =>
								changeParams({ after: '', before: grants.pageInfo.startCursor ?? '' }),
							loadNextPage: () =>
								changeParams({ before: '', after: grants.pageInfo.endCursor ?? '' })
						}}
					/>
				{/if}
			{/if}
		</section>
	</div>
{:else}
	<Alert variant="warning">Access to this team's role assignments has not been approved.</Alert>
{/if}

<style>
	.access-page {
		display: grid;
		gap: var(--nais-space-32);
	}
	.access-section {
		display: grid;
		gap: var(--nais-space-16);
		min-width: 0;
	}
	.condition {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
