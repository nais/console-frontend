<script lang="ts">
	import { FunnelIcon, PersonGroupIcon } from '#lib/icons/index.js';
	import {
		Alert,
		Button,
		Modal,
		Radio,
		RadioGroup,
		Tag,
		Td,
		Th,
		Tr
	} from '#lib/shadcn/ui/index.js';
	import CollapsibleSidebar from '#lib/ui/CollapsibleSidebar.svelte';
	import Collection from '#lib/ui/Collection.svelte';
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import ListFilters from '#lib/ui/ListFilters.svelte';
	import Pagination from '#lib/ui/Pagination.svelte';
	import ResourceTable from '#lib/ui/ResourceTable.svelte';
	import SurfaceCard from '#lib/ui/SurfaceCard.svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { navigating, page } from '$app/state';
	import { graphql } from '$houdini';
	import type { PageProps } from './$types';
	import {
		sourceOptions,
		userAdminFilter,
		userSources,
		usersDependency,
		type Source
	} from './userFilters.js';

	let { data }: PageProps = $props();

	let { AdminUsers, UserInfo } = $derived(data);
	let users = $derived($AdminUsers.data?.users);
	let viewerId = $derived(
		$UserInfo.data?.me.__typename === 'User' ? $UserInfo.data.me.id : undefined
	);
	let filtersOpen = $state(false);
	let search = $derived(data.query);
	const adminOptions = [
		{ value: '', label: 'All users' },
		{ value: 'true', label: 'Admins' },
		{ value: 'false', label: 'Non-admins' }
	];
	const listRoute = '/(console)/admin';
	const navigationOptions = { noScroll: true, keepFocus: true };
	let filterParams = $derived(listUrl().searchParams);
	let filteredSources = $derived(userSources(filterParams));
	let adminFilter = $derived(userAdminFilter(filterParams));
	let paginating = $derived(Boolean(navigating.to) || $AdminUsers.fetching);

	function listUrl() {
		return new URL(navigating.to?.route.id === listRoute ? navigating.to.url : page.url);
	}

	function changeFilter(url: URL, key: string, value: string) {
		if (value) url.searchParams.set(key, value);
		else url.searchParams.delete(key);
		url.searchParams.delete('after');
		url.searchParams.delete('before');
		return goto(url, navigationOptions);
	}

	function changeSource(source: Source, checked: boolean) {
		const url = listUrl();
		const sources = userSources(url.searchParams);
		return changeFilter(
			url,
			'source',
			sourceOptions
				.filter(({ value }) => (value === source ? checked : sources.includes(value)))
				.map(({ value }) => value)
				.join(',')
		);
	}

	function goToPage(direction: 'after' | 'before', cursor: string | null | undefined) {
		if (navigating.to || $AdminUsers.fetching || !cursor) return;
		const url = new URL(page.url);
		url.searchParams.delete(direction === 'after' ? 'before' : 'after');
		url.searchParams.set(direction, cursor);
		return goto(url, navigationOptions);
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

	let selectedUser = $state<{ id: string; email: string; isAdmin: boolean } | null>(null);
	let open = $state(false);
	let saving = $state(false);
	let errors = $state<{ message: string }[]>([]);
	let refreshError = $state(false);
	let action = $derived(
		selectedUser?.isAdmin ? 'Revoke global admin access' : 'Grant global admin access'
	);
	let selfRevocation = $derived(selectedUser?.isAdmin && selectedUser.id === viewerId);

	function confirmChange(user: { id: string; email: string; isAdmin: boolean }) {
		selectedUser = { id: user.id, email: user.email, isAdmin: user.isAdmin };
		errors = [];
		open = true;
	}

	async function changeAdmin() {
		if (!selectedUser || saving) return;
		const { id, email, isAdmin } = selectedUser;
		const revokeOwnAccess = selfRevocation;
		saving = true;
		errors = [];
		refreshError = false;
		try {
			const result = isAdmin
				? await revokeAdmin.mutate({ email })
				: await grantAdmin.mutate({ email });
			if (result.errors?.length) {
				errors = result.errors;
				return;
			}
			const updatedUser =
				result.data &&
				('revokeUserAdmin' in result.data
					? result.data.revokeUserAdmin?.user
					: result.data.grantUserAdmin?.user);
			if (updatedUser?.id !== id || updatedUser.isAdmin !== !isAdmin) {
				errors = [
					{ message: 'The API did not confirm the change. Refresh the list before trying again.' }
				];
				return;
			}
			open = false;
			try {
				if (page.route.id !== listRoute || (navigating.to && navigating.to.route.id !== listRoute))
					return;
				if (revokeOwnAccess) {
					await goto(resolve('/(console)'), { invalidateAll: true, replaceState: true });
				} else {
					const url = listUrl();
					if (userAdminFilter(url.searchParams) !== undefined) {
						url.searchParams.delete('after');
						url.searchParams.delete('before');
					}
					await goto(url, {
						...navigationOptions,
						invalidate: [usersDependency],
						replaceState: true
					});
				}
			} catch (error) {
				console.error('Unable to refresh after updating global admin access:', error);
				refreshError = true;
			}
		} catch (error) {
			console.error('Unable to update global admin access:', error);
			errors = [
				{ message: 'Unable to update global admin access. Refresh the list before trying again.' }
			];
		} finally {
			saving = false;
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
			{#if refreshError}
				<Alert variant="warning">
					Global admin access was updated, but the page could not be refreshed. Reload the page to
					see the current status.
				</Alert>
			{/if}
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
								{sourceOptions.find(({ value }) => value === user.source)?.label ?? 'Unknown'}
							</Td>
							<Td>
								<Button
									variant="secondary"
									size="small"
									disabled={saving}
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
		{#if users || paginating}
			<Pagination
				page={users?.pageInfo}
				fetching={paginating}
				loaders={{
					loadNextPage: () => goToPage('after', users?.pageInfo.endCursor),
					loadPreviousPage: () => goToPage('before', users?.pageInfo.startCursor)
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
				onFilterSubmit={() => changeFilter(listUrl(), 'query', (search = search.trim()))}
				onFilterClear={() => {
					search = '';
					return changeFilter(listUrl(), 'query', '');
				}}
			>
				<details class="filter-section" open>
					<summary class="section-heading">Source</summary>
					<div class="facet-list">
						{#each sourceOptions as { value, label } (value)}
							{const count = $derived(
								users?.facets
									? (users.facets.sources.find((facet) => facet.source === value)?.count ?? 0)
									: undefined
							)}
							<label class="facet-item">
								<input
									type="checkbox"
									checked={filteredSources.includes(value)}
									onchange={(event) => changeSource(value, event.currentTarget.checked)}
								/>
								<span class="facet-label">{label}</span>
								{#if count !== undefined}<span class="facet-count">{count}</span>{/if}
							</label>
						{/each}
					</div>
				</details>
				<details class="filter-section admin-filter" open>
					<summary class="section-heading">Admin access</summary>
					<RadioGroup
						class="facet-list"
						legend="Admin access"
						hideLegend
						value={adminFilter === undefined ? '' : String(adminFilter)}
						onchange={(value) => changeFilter(listUrl(), 'isAdmin', value)}
					>
						{#each adminOptions as { value, label } (value)}
							{const count = $derived(
								value && users?.facets
									? (users.facets.isAdmin.find((facet) => String(facet.value) === value)?.count ??
											0)
									: undefined
							)}
							<Radio {value}>
								<span class="facet-label">{label}</span>
								{#if count !== undefined}<span class="facet-count">{count}</span>{/if}
							</Radio>
						{/each}
					</RadioGroup>
				</details>
			</ListFilters>
		</SurfaceCard>
	</CollapsibleSidebar>
</div>

{#if selectedUser}
	<Modal bind:open header={action} width="small" onBeforeClose={() => !saving}>
		<GraphErrors {errors} />
		{#if selfRevocation}
			<p>
				You are about to remove your own global administrator privileges. You may lose access to the
				administration pages.
			</p>
		{:else}
			<p>
				{selectedUser.isAdmin ? 'Revoke' : 'Grant'} global administrator privileges for
				<strong>{selectedUser.email}</strong>?
			</p>
		{/if}
		{#snippet footer()}
			<Button variant="secondary" disabled={saving} onclick={() => (open = false)}>Cancel</Button>
			<Button disabled={saving} onclick={changeAdmin}>{saving ? 'Saving…' : action}</Button>
		{/snippet}
	</Modal>
{/if}

<style>
	.admin-filter :global(.sh-radio__label) {
		display: flex;
		flex: 1;
		align-items: center;
		gap: var(--nais-space-8);
	}
</style>
