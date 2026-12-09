<script lang="ts">
	import { enhance } from '$app/forms';
	import type { UserInfo$result } from '$houdini';
	import {
		callerID,
		creationDisabledReason,
		creationPermissions
	} from '#lib/domain/persistence/creationAccess.js';
	import { PlusIcon } from '#lib/icons/index.js';
	import {
		Alert,
		BodyLong,
		Button,
		Heading,
		Table,
		Tbody,
		Td,
		Th,
		Thead,
		Tr
	} from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import ButtonWithDisabledReason from '#lib/ui/ButtonWithDisabledReason.svelte';
	import type { ActionData } from './$types';
	import type { loadCustomRoles } from './loadCustomRoles';
	import { accessRolesPath, customRolesPath } from '../teamGrant';
	import CustomRoleForm from './CustomRoleForm.svelte';

	let {
		data,
		form,
		caller,
		team
	}: {
		data: Awaited<ReturnType<typeof loadCustomRoles>>;
		form: ActionData;
		caller: UserInfo$result['me'] | undefined;
		team?: string;
	} = $props();
	const uid = $props.id();
	const grants = $derived(accessRolesPath(team));
	const catalogue = $derived(customRolesPath(team));
	const roleLink = (id: string) => `${catalogue}?${new URLSearchParams({ role: id })}`;
	const roleGrants = (id: string) => `${grants}?${new URLSearchParams({ role: id })}`;
	const ResourceCreationAccess = $derived(
		data.mode === 'list' ? data.ResourceCreationAccess : undefined
	);
	const creationReason = $derived(
		creationDisabledReason($ResourceCreationAccess, caller, team, creationPermissions.role)
	);
	let deleting = $state(false);
</script>

<section aria-labelledby={`${uid}-title`} class="custom-roles">
	<p>
		<a href={data.mode === 'list' ? grants : catalogue}>
			{data.mode === 'list' ? 'Back to role assignments' : 'Back to custom roles'}
		</a>
	</p>

	{#if data.mode === 'list'}
		<GraphErrors errors={$ResourceCreationAccess?.errors} />
		<div class="section-header">
			<div>
				<Heading as="h2" size="medium" id={`${uid}-title`}>Custom roles</Heading>
				<BodyLong>
					Define which permissions a role includes. To give someone a role, use role assignments.
				</BodyLong>
			</div>
			<ButtonWithDisabledReason
				as="a"
				href={roleLink('new')}
				icon={PlusIcon}
				reason={creationReason}
			>
				Create custom role
			</ButtonWithDisabledReason>
		</div>
		{#if data.roles.length}
			<div class="table-scroll">
				<Table aria-labelledby={`${uid}-title`}>
					<Thead>
						<Tr>
							<Th scope="col">Role</Th>
							<Th scope="col">Description</Th>
							<Th scope="col" align="right">Permissions</Th>
						</Tr>
					</Thead>
					<Tbody>
						{#each data.roles as role (role.id)}
							<Tr>
								<Th scope="row"><a href={roleLink(role.id)}>{role.name}</a></Th>
								<Td>{role.description || 'No description'}</Td>
								<Td align="right">{role.permissions.length}</Td>
							</Tr>
						{/each}
					</Tbody>
				</Table>
			</div>
		{:else}
			<BodyLong>
				No custom roles have been created {team ? 'for this team' : 'for this tenant'}.
			</BodyLong>
		{/if}
	{:else if data.mode === 'delete'}
		<Heading as="h2" size="medium" id={`${uid}-title`}>Delete custom role</Heading>
		<BodyLong>
			Delete <strong>{data.role.name}</strong>? This permanently removes the role from the
			{team ? "team's" : "tenant's"} catalogue. A role with active assignments cannot be deleted. Expired
			and removed assignments stay in assignment history.
		</BodyLong>
		{#if !team}
			<BodyLong>
				Assignments on individual teams can also block deletion. To remove those, open Access in the
				team's settings.
			</BodyLong>
		{/if}
		{#if form?.message}
			<Alert variant="error">{form.message}</Alert>
		{/if}
		<p>
			<a href={roleGrants(data.role.id)}>View {team ? '' : 'tenant '}assignments for this role</a>
		</p>
		<form
			method="POST"
			class="actions"
			use:enhance={({ cancel }) => {
				if (deleting) return cancel();
				deleting = true;
				return async ({ update }) => {
					try {
						await update();
					} finally {
						deleting = false;
					}
				};
			}}
		>
			<Button as="a" href={roleLink(data.role.id)} variant="tertiary">Cancel</Button>
			<Button type="submit" variant="danger" loading={deleting} disabled={deleting}>
				Delete role
			</Button>
		</form>
	{:else}
		<div class="section-header">
			<div>
				<Heading as="h2" size="medium" id={`${uid}-title`}>
					{data.mode === 'create' ? 'Create custom role' : data.role.name}
				</Heading>
				<BodyLong>
					{data.mode === 'create'
						? 'Choose the permissions this role should give. Creating a role does not assign it to anyone.'
						: team
							? 'Permission changes apply to everyone who already has this role.'
							: 'Permission changes apply to every assignment of this role, including assignments on individual teams.'}
				</BodyLong>
			</div>
			{#if data.mode === 'edit' && data.canDelete}
				<Button as="a" href={`${roleLink(data.role.id)}&delete=1`} variant="tertiary">
					Delete role
				</Button>
			{/if}
		</div>
		{#if data.mode === 'edit'}
			<p>
				<a href={roleGrants(data.role.id)}>View {team ? '' : 'tenant '}assignments for this role</a>
			</p>
		{/if}
		{#if data.mode === 'edit' && !data.canUpdate}
			<BodyLong>{data.role.description || 'No description'}</BodyLong>
			<Heading as="h3" size="small">Permissions</Heading>
			<ul>
				{#each data.role.permissions as permission (permission)}
					<li><code>{permission}</code></li>
				{/each}
			</ul>
		{:else}
			{#key data.mode === 'create' ? 'new' : data.role.id}
				<CustomRoleForm
					role={data.mode === 'edit' ? data.role : undefined}
					createScope={data.mode === 'create' ? { team, callerID: callerID(caller) } : undefined}
					permissions={data.permissions}
					cancelHref={catalogue}
					{form}
				/>
			{/key}
		{/if}
	{/if}
</section>

<style>
	.custom-roles {
		display: grid;
		gap: var(--nais-space-16);
		overflow-wrap: anywhere;
	}

	.custom-roles > p {
		margin: 0;
	}

	.section-header,
	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--nais-space-12);
	}

	.section-header {
		justify-content: space-between;
	}
</style>
