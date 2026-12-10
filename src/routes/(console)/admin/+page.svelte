<script lang="ts">
	import { invalidate } from '$app/navigation';
	import { graphql, UserSource } from '$houdini';
	import { FunnelIcon, PersonGroupIcon } from '#lib/icons/index.js';
	import { Button, Modal, Tag, Td, Th, Tr } from '#lib/shadcn/ui/index.js';
	import CollapsibleSidebar from '#lib/ui/CollapsibleSidebar.svelte';
	import Collection from '#lib/ui/Collection.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import ListFilters from '#lib/ui/ListFilters.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import ResourceTable from '#lib/ui/ResourceTable.svelte';
	import SurfaceCard from '#lib/ui/SurfaceCard.svelte';
	import { changeParams } from '#lib/utils/searchparams.js';
	import type { PageProps } from './$types';

	type Source = (typeof UserSource)[keyof typeof UserSource];

	let { data }: PageProps = $props();

	let { AdminUsers } = $derived(data);
	let users = $derived($AdminUsers.data?.users);
	let filtersOpen = $state(false);
	let search = $derived(data.query);
	const sourceLabels: Record<Source, string> = { NAIS: 'Nais', TENANT: 'Tenant' };
	let sourceFacets = $derived([
		...(users?.facets?.sources ?? []),
		...data.sources
			.filter((source) => !users?.facets?.sources.some((facet) => facet.source === source))
			.map((source) => ({ source, count: null }))
	]);
	let adminFacets = $derived(users?.facets?.isAdmin ?? []);

	function changeFilters(filters: Record<string, string>) {
		return changeParams({ ...filters, after: '', before: '' }, { noScroll: true, keepFocus: true });
	}

	function toggleSource(source: Source) {
		const sources = data.sources.includes(source)
			? data.sources.filter((selected) => selected !== source)
			: [...data.sources, source];
		return changeFilters({ source: sources.join(',') });
	}

	const grantAdmin = graphql(`
		mutation AdminGrantUserAdmin($email: String!) {
			grantUserAdmin(input: { userEmail: $email }) {
				user {
					id
					isAdmin
				}
			}
		}
	`);
	const revokeAdmin = graphql(`
		mutation AdminRevokeUserAdmin($email: String!) {
			revokeUserAdmin(input: { userEmail: $email }) {
				user {
					id
					isAdmin
				}
			}
		}
	`);

	let selectedUser = $state<{ email: string; isAdmin: boolean } | null>(null);
	let open = $state(false);
	let saving = $state(false);
	let errors = $state<{ message: string }[]>([]);
	let action = $derived(selectedUser?.isAdmin ? 'Revoke admin access' : 'Grant admin access');

	function confirmChange(user: { email: string; isAdmin: boolean }) {
		selectedUser = { email: user.email, isAdmin: user.isAdmin };
		errors = [];
		open = true;
	}

	async function changeAdmin() {
		if (!selectedUser || saving) return;
		const { email, isAdmin } = selectedUser;
		saving = true;
		errors = [];
		try {
			const result = isAdmin
				? await revokeAdmin.mutate({ email })
				: await grantAdmin.mutate({ email });
			if (result.errors?.length) {
				errors = result.errors;
				return;
			}
			open = false;
		} catch {
			errors = [{ message: 'Unable to update admin access. Try again.' }];
			return;
		} finally {
			saving = false;
		}
		// Changing admin status can move a user out of the filtered list and change facet counts.
		if (data.isAdmin !== undefined && users?.edges.length === 1 && users.pageInfo.hasPreviousPage) {
			await changeFilters({});
		} else {
			await invalidate('admin:users');
		}
	}
</script>

<div class="layout-two-column">
	<div>
		<Collection
			title="Users"
			icon={PersonGroupIcon}
			headerBorder={false}
			count={users?.pageInfo.totalCount}
		>
			{#snippet actions()}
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
			<GraphErrors errors={$AdminUsers.errors} />
			{#if users?.edges.length}
				<ResourceTable label="Users" interactive={false}>
					{#snippet header()}
						<Th>Name</Th>
						<Th>Email</Th>
						<Th>External ID</Th>
						<Th>Source</Th>
						<Th>Actions</Th>
					{/snippet}
					{#each users.edges as { node: user } (user.id)}
						<Tr>
							<Td>
								{user.name}
								{#if user.isAdmin}
									<Tag size="xsmall">Admin</Tag>
								{/if}
							</Td>
							<Td>{user.email}</Td>
							<Td>{user.externalID}</Td>
							<Td>
								{user.source ? (sourceLabels[user.source] ?? 'Unknown') : 'Unknown'}
							</Td>
							<Td>
								<Button
									variant="secondary"
									size="small"
									aria-label={`${user.isAdmin ? 'Revoke' : 'Grant'} admin access for ${user.email}`}
									onclick={() => confirmChange(user)}
								>
									{user.isAdmin ? 'Revoke admin access' : 'Grant admin access'}
								</Button>
							</Td>
						</Tr>
					{/each}
				</ResourceTable>
			{:else if users}
				<EmptyState
					title="No users found."
					description="Try a different name or email, or adjust the filters."
				/>
			{/if}
		</Collection>
		{#if users}
			<Pagination
				page={users.pageInfo}
				loaders={{
					loadNextPage: () => changeParams({ after: users?.pageInfo.endCursor ?? '', before: '' }),
					loadPreviousPage: () =>
						changeParams({ before: users?.pageInfo.startCursor ?? '', after: '' })
				}}
			/>
		{/if}
	</div>
	<CollapsibleSidebar bind:open={filtersOpen}>
		<SurfaceCard title="Filters">
			<ListFilters
				filter={search}
				searchPlaceholder="Filter by name or email"
				searchLabel="Filter users by name or email"
				onFilterInput={(value) => (search = value)}
				onFilterSubmit={() => changeFilters({ query: (search = search.trim()) })}
				onFilterClear={() => {
					search = '';
					return changeFilters({ query: '' });
				}}
			>
				{#if sourceFacets.length}
					<details class="filter-section" open>
						<summary class="section-heading">Source</summary>
						<div class="facet-list">
							{#each sourceFacets as { source, count } (source)}
								<label class="facet-item">
									<input
										type="checkbox"
										checked={data.sources.includes(source)}
										onchange={() => toggleSource(source)}
									/>
									<span class="facet-label">{sourceLabels[source] ?? source}</span>
									{#if count !== null}<span class="facet-count">{count}</span>{/if}
								</label>
							{/each}
						</div>
					</details>
				{/if}
				{#if adminFacets.length || data.isAdmin !== undefined}
					<details class="filter-section" open>
						<summary class="section-heading">Admin access</summary>
						<div class="facet-list">
							{#each [true, false] as value (value)}
								{const count = $derived(adminFacets.find((facet) => facet.value === value)?.count)}
								<label class="facet-item">
									<input
										type="checkbox"
										checked={data.isAdmin === value}
										onchange={() =>
											changeFilters({ isAdmin: data.isAdmin === value ? '' : String(value) })}
									/>
									<span class="facet-label">{value ? 'Admin' : 'Non-admin'}</span>
									{#if count !== undefined}<span class="facet-count">{count}</span>{/if}
								</label>
							{/each}
						</div>
					</details>
				{/if}
			</ListFilters>
		</SurfaceCard>
	</CollapsibleSidebar>
</div>

{#if selectedUser}
	<Modal bind:open header={action} width="small" onBeforeClose={() => !saving}>
		<GraphErrors {errors} />
		<p>{action} for <strong>{selectedUser.email}</strong>?</p>
		{#snippet footer()}
			<Button variant="secondary" disabled={saving} onclick={() => (open = false)}>Cancel</Button>
			<Button disabled={saving} onclick={changeAdmin}>{saving ? 'Saving…' : action}</Button>
		{/snippet}
	</Modal>
{/if}
