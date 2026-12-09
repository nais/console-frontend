<script lang="ts">
	import { enhance } from '$app/forms';
	import type { TeamCustomRolePermissionCatalogue$result } from '$houdini';
	import CreationSubmit from '#lib/domain/persistence/CreationSubmit.svelte';
	import { creationPermissions } from '#lib/domain/persistence/creationAccess.js';
	import { createAccessCheck } from '#lib/domain/persistence/creationAccess.svelte.js';
	import {
		Alert,
		BodyShort,
		Button,
		Checkbox,
		Heading,
		Select,
		Tag,
		Textarea,
		TextField,
		ToggleGroup,
		ToggleGroupItem
	} from '#lib/shadcn/ui/index.js';
	import { untrack } from 'svelte';
	import type { Role } from './customRoles';
	import type { ActionData } from './$types';

	type Permission =
		TeamCustomRolePermissionCatalogue$result['accessPermissions']['edges'][number]['node'];

	let {
		role,
		createScope,
		permissions,
		cancelHref,
		form
	}: {
		role?: Role;
		createScope?: { team?: string; callerID: string | undefined };
		permissions: readonly Permission[];
		cancelHref: string;
		form: ActionData;
	} = $props();

	const uid = $props.id();
	const original = untrack(
		() => form?.original ?? role ?? { name: '', description: '', permissions: [] }
	);
	const initial = untrack(() => form?.draft ?? original);
	let name = $state(initial.name);
	let description = $state(initial.description);
	let selected = $state([...initial.permissions]);
	let search = $state('');
	let resource = $state('');
	let view = $state('browse');
	let results: HTMLDivElement | undefined = $state();
	let saving = $state(false);
	const roleName = $derived(name.trim());
	const validName = $derived(!!roleName && new TextEncoder().encode(roleName).length <= 120);
	const access = createAccessCheck(creationPermissions.role, () => ({
		callerID: createScope?.callerID,
		teamSlug: createScope?.team,
		resourceName: validName ? roleName : ''
	}));
	const canCreate = $derived(validName && selected.length > 0 && access.allowed);

	const originalPermissions = new Set(original.permissions);
	const selectedPermissions = $derived(new Set(selected));
	const review = $derived(view === 'review');
	const terms = $derived(search.toLowerCase().trim().split(/\s+/).filter(Boolean));
	const addedCount = $derived(
		selected.filter((permission) => !originalPermissions.has(permission)).length
	);
	const removed = $derived(
		original.permissions.filter((permission) => !selectedPermissions.has(permission))
	);
	const groups = $derived.by(() => {
		const entries: Pick<Permission, 'name' | 'description' | 'targetKind'>[] = [...permissions];
		const available = new Set(permissions.map((permission) => permission.name));
		for (const permission of original.permissions) {
			if (!available.has(permission)) {
				entries.push({
					name: permission,
					description: 'This permission is no longer listed in the catalogue.',
					targetKind: 'Other'
				});
			}
		}
		return Object.entries(Object.groupBy(entries, (entry) => entry.targetKind))
			.map(([kind, items]) => ({
				kind,
				label: kind.replace(/([A-Z])([A-Z][a-z])/g, '$1 $2').replace(/([a-z0-9])([A-Z])/g, '$1 $2'),
				items: (items ?? []).sort((a, b) => a.name.localeCompare(b.name))
			}))
			.sort((a, b) => a.label.localeCompare(b.label));
	});
	const hasFilters = $derived(Boolean(resource || terms.length));
	const visiblePermissions = $derived(
		new Set(
			review
				? [...selected, ...removed]
				: groups
						.filter(({ kind }) => !resource || resource === kind)
						.flatMap(({ kind, label, items }) => {
							const resourceText =
								kind === 'Application' || kind === 'Job' ? `${label} workloads` : label;
							return items
								.filter(({ name, description }) => {
									const text = `${resourceText} ${name} ${description}`.toLowerCase();
									return terms.every((term) => text.includes(term));
								})
								.map(({ name }) => name);
						})
		)
	);

	function resetResults() {
		if (results) results.scrollTop = 0;
	}

	function toggle(permission: string, checked: boolean) {
		selected = checked ? [...selected, permission] : selected.filter((name) => name !== permission);
		if (review && !checked && !originalPermissions.has(permission)) {
			results?.focus({ preventScroll: true });
		}
	}
</script>

<form
	method="POST"
	class="role-form"
	use:enhance={({ cancel }) => {
		if (saving || (!role && !canCreate)) return cancel();
		saving = true;
		return async ({ update }) => {
			try {
				await update();
			} finally {
				saving = false;
			}
		};
	}}
>
	{#if form?.message}<Alert variant="error">{form.message}</Alert>{/if}
	{#if role}
		<input type="hidden" name="original-name" value={original.name} />
		<input type="hidden" name="original-description" value={original.description} />
		{#each original.permissions as permission (permission)}
			<input type="hidden" name="original-permissions" value={permission} />
		{/each}
	{/if}
	<div class="role-details">
		<TextField label="Role name" name="name" bind:value={name} required maxlength={120} />
		<Textarea label="Description (optional)" name="description" bind:value={description} rows={3} />
	</div>

	<section class="permissions" aria-labelledby={`${uid}-permissions`}>
		<div class="permission-heading">
			<Heading as="h3" size="small" id={`${uid}-permissions`}>Permissions</Heading>
			<BodyShort id={`${uid}-count`} role="status" weight="semibold">
				{selected.length}
				{selected.length === 1 ? 'permission' : 'permissions'} selected
				{#if role && (addedCount || removed.length)}
					({addedCount} added, {removed.length} removed)
				{/if}
			</BodyShort>
		</div>
		<ToggleGroup label="Permission view" size="small" bind:value={view} onchange={resetResults}>
			<ToggleGroupItem value="browse">Browse permissions</ToggleGroupItem>
			<ToggleGroupItem value="review">Review selection</ToggleGroupItem>
		</ToggleGroup>
		{#if review}
			{#if role}
				<BodyShort>
					Uncheck a permission to remove it. Check it again to undo the removal.
				</BodyShort>
			{/if}
		{:else}
			<BodyShort>Choose at least one permission.</BodyShort>
			<div class="permission-controls">
				<TextField
					label="Search permissions"
					placeholder="Search by name, action, or description"
					type="search"
					bind:value={search}
					oninput={resetResults}
					onkeydown={(event) => {
						if (event.key === 'Enter') event.preventDefault();
					}}
				/>
				<Select label="Resource" bind:value={resource} onchange={resetResults}>
					<option value="">All resources</option>
					{#each groups as { kind, label } (kind)}
						<option value={kind}>{label}</option>
					{/each}
				</Select>
			</div>
		{/if}
		<div
			class="permission-results"
			role="region"
			aria-label={review ? 'Selection and changes' : 'Permission catalogue'}
			aria-describedby={`${uid}-count`}
			tabindex="-1"
			bind:this={results}
		>
			{#if !visiblePermissions.size}
				<div class="permission-empty">
					<BodyShort>
						{review
							? 'No permissions selected. Browse permissions to add some.'
							: hasFilters
								? 'No permissions match your filters.'
								: 'No permissions are available.'}
					</BodyShort>
					{#if !review && hasFilters}
						<Button
							variant="tertiary"
							size="small"
							onclick={() => {
								search = '';
								resource = '';
								resetResults();
							}}
						>
							Clear filters
						</Button>
					{/if}
				</div>
			{/if}
			{#each groups as { kind, label, items } (kind)}
				<div
					class="permission-group"
					hidden={!items.some(({ name }) => visiblePermissions.has(name))}
				>
					<Heading as="h4" size="xsmall" class="resource-heading">{label}</Heading>
					<ul>
						{#each items as item (item.name)}
							{const checked = $derived(selectedPermissions.has(item.name))}
							<li hidden={!visiblePermissions.has(item.name)}>
								<Checkbox
									name="permissions"
									value={item.name}
									{checked}
									size="small"
									description={permissionDescription}
									onchange={(event) => toggle(item.name, event.currentTarget.checked)}
								>
									<code>{item.name}</code>
								</Checkbox>
								{#snippet permissionDescription()}
									{item.description}
									{#if review && role}
										{#if !checked}
											<Tag variant="warning" size="xsmall">Removed</Tag>
										{:else if !originalPermissions.has(item.name)}
											<Tag variant="success" size="xsmall">Added</Tag>
										{/if}
									{/if}
								{/snippet}
							</li>
						{/each}
					</ul>
				</div>
			{/each}
		</div>
	</section>

	<div class="actions">
		<Button as="a" href={cancelHref} variant="tertiary">Cancel</Button>
		{#if role}
			<Button type="submit" loading={saving} disabled={saving}>Save changes</Button>
		{:else}
			<CreationSubmit {access} loading={saving} disabled={saving || !validName || !selected.length}>
				Create custom role
			</CreationSubmit>
		{/if}
	</div>
</form>

<style>
	.role-form,
	.role-details,
	.permissions {
		display: grid;
		gap: var(--nais-space-12);
	}

	.role-form {
		gap: var(--nais-space-24);
	}

	.role-details {
		max-inline-size: 65ch;
	}

	.permission-heading,
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--nais-space-12);
	}

	.permission-heading {
		justify-content: space-between;
	}

	.permission-controls {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
		gap: var(--nais-space-12);
		align-items: end;
	}

	.permission-results {
		max-block-size: 50dvh;
		overflow: auto;
		border: var(--sh-border-width) solid var(--border);
		border-radius: var(--nais-radius-8);
		background: var(--card);
	}

	.permission-group :global(.resource-heading) {
		padding: var(--nais-space-8) var(--nais-space-12);
		background: var(--secondary);
	}

	.permission-group ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.permission-group li,
	.permission-empty {
		padding: var(--nais-space-8) var(--nais-space-12);
	}

	.permission-group li:not([hidden]) + li {
		border-block-start: var(--sh-border-width) solid var(--border);
	}

	.permission-group code {
		font-family: var(--sh-font-family-mono);
		overflow-wrap: anywhere;
	}

	.permission-empty {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--nais-space-8);
	}

	@media (max-width: 767px) {
		.permission-controls {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
