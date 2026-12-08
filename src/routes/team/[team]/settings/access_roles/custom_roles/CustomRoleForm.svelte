<script lang="ts">
	import { enhance } from '$app/forms';
	import type { TeamCustomRolePermissionCatalogue$result } from '$houdini';
	import {
		Alert,
		BodyLong,
		Button,
		Checkbox,
		Heading,
		Textarea,
		TextField
	} from '#lib/shadcn/ui/index.js';
	import { untrack } from 'svelte';
	import type { Role } from './customRoles';
	import type { ActionData } from './$types';

	type Permission =
		TeamCustomRolePermissionCatalogue$result['accessPermissions']['edges'][number]['node'];

	let {
		role,
		permissions,
		cancelHref,
		form
	}: {
		role?: Role;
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
	let selectedOnly = $state(false);
	let saving = $state(false);

	const needle = $derived(search.trim().toLowerCase());
	const groups = $derived.by(() => {
		const entries: Pick<Permission, 'name' | 'description' | 'targetKind'>[] = [...permissions];
		const available = new Set(permissions.map((permission) => permission.name));
		for (const permission of original.permissions) {
			if (!available.has(permission)) {
				entries.push({
					name: permission,
					description: 'This permission is not available in the team catalogue.',
					targetKind: 'Other'
				});
			}
		}
		return Object.entries(
			Object.groupBy(entries, (entry) => entry.targetKind.replace(/([a-z])([A-Z])/g, '$1 $2'))
		).sort(([a], [b]) => a.localeCompare(b));
	});
	const filtered = $derived(
		groups.map(([group, entries]) => ({
			group,
			items:
				entries?.map((entry) => ({
					...entry,
					visible:
						(!selectedOnly || selected.includes(entry.name)) &&
						`${group} ${entry.name} ${entry.description}`.toLowerCase().includes(needle)
				})) ?? []
		}))
	);
	const hasMatches = $derived(filtered.some(({ items }) => items.some(({ visible }) => visible)));

	function toggle(permission: string, checked: boolean) {
		selected = checked ? [...selected, permission] : selected.filter((name) => name !== permission);
	}
</script>

<form
	method="POST"
	class="role-form"
	use:enhance={({ cancel }) => {
		if (saving) return cancel();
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
		<Heading as="h3" size="small" id={`${uid}-permissions`}>Permissions</Heading>
		<BodyLong>
			Choose at least one permission. Search by resource, action, or permission name.
		</BodyLong>
		<div class="permission-controls">
			<TextField
				label="Search permissions"
				type="search"
				bind:value={search}
				onkeydown={(event) => {
					if (event.key === 'Enter') event.preventDefault();
				}}
			/>
			<Checkbox bind:checked={selectedOnly} size="small">Show selected only</Checkbox>
		</div>
		<BodyLong aria-live="polite">
			{selected.length}
			{selected.length === 1 ? 'permission' : 'permissions'} selected
		</BodyLong>
		{#if !hasMatches}
			<BodyLong>
				{needle
					? 'No permissions match your search.'
					: selectedOnly
						? 'No permissions selected.'
						: 'No permissions are available.'}
			</BodyLong>
		{/if}
		<div class="permission-groups">
			{#each filtered as { group, items } (group)}
				{const visibleCount = $derived(items.filter(({ visible }) => visible).length)}
				{const selectedCount = $derived(items.filter(({ name }) => selected.includes(name)).length)}
				<details hidden={!visibleCount} open={!!needle || selectedOnly}>
					<summary>
						{group}
						({needle || selectedOnly
							? `${visibleCount} shown`
							: `${selectedCount} of ${items.length} selected`})
					</summary>
					<ul>
						{#each items as item (item.name)}
							<li hidden={!item.visible}>
								<Checkbox
									name="permissions"
									value={item.name}
									checked={selected.includes(item.name)}
									size="small"
									onchange={(event) => toggle(item.name, event.currentTarget.checked)}
									description={item.description}
								>
									{item.name}
								</Checkbox>
							</li>
						{/each}
					</ul>
				</details>
			{/each}
		</div>
	</section>

	<div class="actions">
		<Button as="a" href={cancelHref} variant="tertiary">Cancel</Button>
		<Button type="submit" loading={saving} disabled={saving}>
			{role ? 'Save changes' : 'Create custom role'}
		</Button>
	</div>
</form>

<style>
	.role-form,
	.role-details,
	.permissions,
	.permission-groups {
		display: grid;
		gap: var(--nais-space-12);
	}

	.role-form {
		gap: var(--nais-space-24);
	}

	.role-details {
		max-inline-size: 65ch;
	}

	.permission-controls,
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: var(--nais-space-12);
	}

	.permission-groups details {
		border: var(--sh-border-width) solid var(--border);
		border-radius: var(--nais-radius-8);
		background: var(--card);
	}

	.permission-groups summary {
		cursor: pointer;
		padding: var(--nais-space-12);
		font-weight: var(--sh-font-weight-semibold);
	}

	.permission-groups ul {
		list-style: none;
		margin: 0;
		padding: 0 var(--nais-space-12) var(--nais-space-12);
	}

	.permission-groups li:not([hidden]) + li {
		margin-block-start: var(--nais-space-8);
	}
</style>
