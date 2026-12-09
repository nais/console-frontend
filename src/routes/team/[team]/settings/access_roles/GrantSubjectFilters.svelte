<script lang="ts">
	import type { TeamAccessGrantSubjects$result } from '$houdini';
	import { Alert, BodyShort, Button, Select } from '#lib/shadcn/ui/index.js';
	import ListFilters from '#lib/ui/ListFilters.svelte';
	import SearchField from '#lib/ui/SearchField.svelte';
	import { changeParams } from '#lib/utils/searchparams.js';
	import {
		grantSourceLabels,
		inheritanceQueryValues,
		recipientCursorReset,
		recipientTypeLabels,
		roleCursorReset,
		selectedRoleCursorReset,
		type GrantInheritance,
		type GrantSubjectFilters
	} from './grantSubjectFilters';

	type Facets = TeamAccessGrantSubjects$result['team']['accessGrantSubjects']['facets'];
	type Choice = { value: string; label: string; count: number };
	type RolePage = Facets['roles']['pageInfo'];

	const {
		filters,
		facets,
		roleSearch,
		tenant = false,
		inheritance = 'TEAM_ONLY',
		canReadInherited = false
	}: {
		filters: GrantSubjectFilters;
		facets?: Facets;
		roleSearch: string;
		tenant?: boolean;
		inheritance?: GrantInheritance;
		canReadInherited?: boolean;
	} = $props();
	const uid = $props.id();
	let search = $derived(filters.search);
	let roleQuery = $derived(roleSearch);
	let pending = $state(false);
	let failed = $state(false);
	let retryKey = $state(0);

	const roleOptions = $derived(facets?.roles.edges.map(({ node }) => node) ?? []);
	const selectedRoles = $derived(facets?.selectedRoles.edges.map(({ node }) => node) ?? []);
	const roleChoices = $derived(
		[
			...selectedRoles.filter(({ roleID }) => !roleOptions.some((role) => role.roleID === roleID)),
			...roleOptions
		].map(({ roleID, name, count }) => ({ value: roleID, label: name, count }))
	);
	const recipientChoices = $derived(
		(facets?.recipientTypes ?? []).map(({ value, count }) => ({
			value,
			label:
				value !== 'GROUP'
					? recipientTypeLabels[value]
					: tenant || inheritance === 'INHERITED_ONLY'
						? 'Tenant groups'
						: inheritance === 'INCLUDE_INHERITED'
							? 'Groups'
							: 'Team groups',
			count
		}))
	);
	const sourceChoices = $derived(
		(facets?.managed ?? []).map(({ value, count }) => {
			const source = value ? 'managed' : 'manual';
			return {
				value: source,
				label: grantSourceLabels[source],
				count
			};
		})
	);

	async function navigate(changes: Record<string, string>) {
		if (pending) return;
		pending = true;
		failed = false;
		try {
			await changeParams(changes, { noScroll: true, keepFocus: true });
		} catch {
			search = filters.search;
			roleQuery = roleSearch;
			retryKey++;
			failed = true;
		} finally {
			pending = false;
		}
	}

	function changeFilter(changes: Record<string, string>) {
		return navigate({
			...recipientCursorReset,
			...roleCursorReset,
			...selectedRoleCursorReset,
			...changes
		});
	}
</script>

{#snippet choices(
	filter: 'recipientType' | 'role' | 'source',
	selected: readonly string[],
	options: Choice[]
)}
	<div class="facet-list" role="group" aria-labelledby={`${uid}-${filter}-heading`}>
		{#each options as { value, label, count } (value)}
			<label class="facet-item">
				<input
					type="checkbox"
					{value}
					checked={selected.includes(value)}
					onchange={({ currentTarget }) => {
						const next = currentTarget.checked
							? [...selected, value]
							: selected.filter((item) => item !== value);
						return changeFilter({ [filter]: next.join(',') });
					}}
				/>
				<span class="facet-label" title={label}>{label}</span>
				<span class="facet-count">{count}</span>
			</label>
		{/each}
	</div>
{/snippet}

{#snippet rolePages(page: RolePage | undefined, cursor: 'role' | 'selectedRole', label: string)}
	{#if page?.hasPreviousPage || page?.hasNextPage}
		<div class="role-pages">
			<Button
				type="button"
				variant="tertiary"
				size="small"
				disabled={!page.hasPreviousPage}
				onclick={() =>
					navigate({ [`${cursor}After`]: '', [`${cursor}Before`]: page.startCursor ?? '' })}
			>
				Previous {label}
			</Button>
			<Button
				type="button"
				variant="tertiary"
				size="small"
				disabled={!page.hasNextPage}
				onclick={() =>
					navigate({ [`${cursor}Before`]: '', [`${cursor}After`]: page.endCursor ?? '' })}
			>
				Next {label}
			</Button>
		</div>
	{/if}
{/snippet}

{#if failed}
	<Alert variant="error">Could not update filters. Try again.</Alert>
{/if}
{#key retryKey}
	<fieldset disabled={pending} aria-busy={pending}>
		<legend class="sr-only">Filter role assignments</legend>
		<ListFilters
			filter={search}
			searchLabel="Search by who roles are assigned to"
			searchPlaceholder="Name, email or repository"
			onFilterInput={(value) => (search = value)}
			onFilterSubmit={() => changeFilter({ q: search.trim() })}
			onFilterClear={() => changeFilter({ q: '' })}
		>
			{#if canReadInherited && !tenant}
				<Select
					label="Assignment scope"
					value={inheritanceQueryValues[inheritance]}
					onchange={({ currentTarget }) => changeFilter({ inheritance: currentTarget.value })}
				>
					<option value={inheritanceQueryValues.TEAM_ONLY}>Team only</option>
					<option value={inheritanceQueryValues.INCLUDE_INHERITED}>Include inherited</option>
					<option value={inheritanceQueryValues.INHERITED_ONLY}>Inherited only</option>
				</Select>
			{/if}
			<details class="filter-section" open>
				<summary class="section-heading" id={`${uid}-recipientType-heading`}> Assigned to </summary>
				{@render choices('recipientType', filters.recipientTypes, recipientChoices)}
			</details>

			<details class="filter-section" open>
				<summary class="section-heading" id={`${uid}-source-heading`}>Assignment source</summary>
				{@render choices('source', filters.sources, sourceChoices)}
			</details>

			<details class="filter-section" open>
				<summary class="section-heading">Assignment terms</summary>
				<div class="facet-list">
					<label class="facet-item">
						<input
							type="checkbox"
							checked={!!filters.expiresBefore}
							onchange={(event) =>
								changeFilter({ expiring: event.currentTarget.checked ? 'true' : '' })}
						/>
						<span>Expiring in the next 30 days</span>
					</label>
					<label class="facet-item">
						<input
							type="checkbox"
							checked={filters.conditional}
							onchange={(event) =>
								changeFilter({ conditional: event.currentTarget.checked ? 'true' : '' })}
						/>
						<span>Has a condition</span>
					</label>
				</div>
			</details>

			<details class="filter-section" open>
				<summary class="section-heading" id={`${uid}-role-heading`}>Role</summary>
				<SearchField
					label="Search roles"
					placeholder="Find a role by name"
					value={roleQuery}
					oninput={(value) => (roleQuery = value)}
					onsubmit={() => navigate({ ...roleCursorReset, roleSearch: roleQuery.trim() })}
					onclear={() => navigate({ ...roleCursorReset, roleSearch: '' })}
				/>
				{@render choices('role', filters.roleIDs, roleChoices)}
				{#if roleSearch && facets && !roleOptions.length}
					<BodyShort size="small">No assigned roles match this search.</BodyShort>
				{/if}
				{@render rolePages(facets?.roles.pageInfo, 'role', 'roles')}
				{@render rolePages(facets?.selectedRoles.pageInfo, 'selectedRole', 'selected roles')}
			</details>
		</ListFilters>
	</fieldset>
{/key}

<style>
	fieldset {
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}
	.role-pages {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
	}
</style>
