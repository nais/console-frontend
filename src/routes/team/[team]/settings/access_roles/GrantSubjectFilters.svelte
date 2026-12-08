<script lang="ts">
	import type { TeamAccessGrantSubjects$result } from '$houdini';
	import { Alert, BodyShort, Button, Checkbox, ReadMore, Select } from '#lib/shadcn/ui/index.js';
	import ListFilters from '#lib/ui/ListFilters.svelte';
	import SearchField from '#lib/ui/SearchField.svelte';
	import { changeParams } from '#lib/utils/searchparams.js';
	import {
		grantFilterParams,
		hasGrantFilters,
		recipientCursorReset,
		recipientTypeLabels,
		roleCursorReset,
		type GrantSubjectFilters
	} from './grantSubjectFilters';

	type Facets = TeamAccessGrantSubjects$result['team']['accessGrantSubjects']['facets'];

	const {
		filters,
		facets,
		roleSearch
	}: { filters: GrantSubjectFilters; facets?: Facets; roleSearch: string } = $props();
	let search = $derived(filters.search);
	let roleQuery = $derived(roleSearch);
	let moreOpen = $derived(filters.conditional || !!filters.expiresBefore);
	let pending = $state(false);
	let failed = $state(false);
	let retryKey = $state(0);

	const roleOptions = $derived(facets?.roles.nodes ?? []);
	const selectedRole = $derived(facets?.selectedRole);
	const rolePage = $derived(facets?.roles.pageInfo);
	const source = $derived(filters.managed === null ? '' : filters.managed ? 'managed' : 'manual');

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
		return navigate({ ...recipientCursorReset, ...roleCursorReset, ...changes });
	}

	function clearFilters() {
		if (pending) return;
		search = '';
		roleQuery = '';
		return changeFilter({
			...Object.fromEntries(grantFilterParams.map((key) => [key, ''])),
			roleSearch: ''
		});
	}
</script>

{#if failed}
	<Alert variant="error">Could not update filters. Try again.</Alert>
{/if}
{#key retryKey}
	<fieldset disabled={pending} aria-busy={pending}>
		<legend class="sr-only">Filter team grant recipients</legend>
		<ListFilters
			filter={search}
			searchLabel="Search recipients"
			searchPlaceholder="Name, email or repository"
			onFilterInput={(value) => (search = value)}
			onFilterSubmit={() => changeFilter({ q: search.trim() })}
			onFilterClear={() => changeFilter({ q: '' })}
		>
			<Select
				label="Recipient type"
				size="small"
				value={filters.recipientType ?? ''}
				onchange={(event) => changeFilter({ recipientType: event.currentTarget.value })}
			>
				<option value="">Any recipient type</option>
				{#each facets?.recipientTypes ?? [] as { value, count } (value)}
					<option {value}>{recipientTypeLabels[value]} ({count})</option>
				{/each}
			</Select>

			<div class="role-options">
				<SearchField
					label="Search roles"
					placeholder="Find a role by name"
					value={roleQuery}
					oninput={(value) => (roleQuery = value)}
					onsubmit={() => navigate({ ...roleCursorReset, roleSearch: roleQuery.trim() })}
					onclear={() => navigate({ ...roleCursorReset, roleSearch: '' })}
				/>
				<Select
					label="Role"
					size="small"
					value={filters.roleID}
					onchange={(event) => changeFilter({ role: event.currentTarget.value })}
				>
					<option value="">Any role</option>
					{#if selectedRole && !roleOptions.some(({ roleID }) => roleID === selectedRole.roleID)}
						<option value={selectedRole.roleID}>{selectedRole.name} ({selectedRole.count})</option>
					{/if}
					{#each roleOptions as { roleID, name, count } (roleID)}
						<option value={roleID}>{name} ({count})</option>
					{/each}
				</Select>
				{#if roleSearch && facets && !roleOptions.length}
					<BodyShort size="small">No granted roles match this search.</BodyShort>
				{/if}
				{#if rolePage?.hasPreviousPage || rolePage?.hasNextPage}
					<div class="role-pages">
						<Button
							type="button"
							variant="tertiary"
							size="small"
							disabled={!rolePage.hasPreviousPage}
							onclick={() => navigate({ roleAfter: '', roleBefore: rolePage.startCursor ?? '' })}
						>
							Previous roles
						</Button>
						<Button
							type="button"
							variant="tertiary"
							size="small"
							disabled={!rolePage.hasNextPage}
							onclick={() => navigate({ roleBefore: '', roleAfter: rolePage.endCursor ?? '' })}
						>
							Next roles
						</Button>
					</div>
				{/if}
			</div>

			<Select
				label="Grant source"
				size="small"
				value={source}
				onchange={(event) => changeFilter({ source: event.currentTarget.value })}
			>
				<option value="">Any source</option>
				{#each facets?.managed ?? [] as { value, count } (value)}
					<option value={value ? 'managed' : 'manual'}>
						{value ? 'Managed' : 'Manually assigned'} ({count})
					</option>
				{/each}
			</Select>

			<ReadMore header="More filters" bind:open={moreOpen}>
				<div class="more-filters">
					<Checkbox
						size="small"
						checked={!!filters.expiresBefore}
						onchange={(event) =>
							changeFilter({ expiring: event.currentTarget.checked ? 'true' : '' })}
					>
						Expiring in the next 30 days
					</Checkbox>
					<Checkbox
						size="small"
						checked={filters.conditional}
						onchange={(event) =>
							changeFilter({ conditional: event.currentTarget.checked ? 'true' : '' })}
					>
						Has a condition
					</Checkbox>
				</div>
			</ReadMore>

			{#if hasGrantFilters(filters) || roleSearch}
				<Button type="button" variant="tertiary" size="small" onclick={clearFilters}>
					Clear filters
				</Button>
			{/if}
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
	.role-options,
	.more-filters {
		display: grid;
		gap: var(--nais-space-8);
	}
	.role-pages {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
	}
</style>
