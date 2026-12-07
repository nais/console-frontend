<script lang="ts">
	import { enhance } from '$app/forms';
	import { PlusIcon, TrashIcon } from '#lib/icons/index.js';
	import {
		Alert,
		BodyShort,
		Button,
		Heading,
		Select,
		Tag,
		TextField
	} from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { untrack } from 'svelte';
	import {
		assignmentCondition,
		assignmentExpiry,
		newRoleAssignment,
		type RoleAssignment
	} from '../../../assignment';
	import { editedExpiry, grantAssignment } from '../../../grantTerms';
	import { canEditRole, editableRole } from '../../../recipientRoleEditor';
	import RoleAssignmentEditor from '../../../RoleAssignmentEditor.svelte';
	import { accessRolesPath, recipientRolesPath } from '../../../teamGrant';
	import type { PageProps } from './$types';

	type EditorData = Pick<
		PageProps['data'],
		| 'teamSlug'
		| 'TeamAccessRoles'
		| 'snapshot'
		| 'access'
		| 'details'
		| 'detailErrors'
		| 'recipient'
		| 'environments'
	>;
	let { data, form }: { data: EditorData; form: PageProps['form'] } = $props();
	const { TeamAccessRoles } = $derived(data);
	const isAudience = $derived(data.recipient.__typename === 'Audience');
	const uid = $props.id();
	const grants = $derived(new Map(data.snapshot.grants.map((grant) => [grant.id, grant])));
	const locked = $derived(
		data.snapshot.grants.filter(
			(grant) => grant.managed || !editableRole(data.access, data.details[grant.roleID], isAudience)
		)
	);
	const recipient = $derived(
		data.recipient.__typename === 'ServiceAccount'
			? `${data.recipient.name} (service account)`
			: data.recipient.__typename === 'User'
				? data.recipient.email
				: data.recipient.name
	);
	type Entry = { key: number; grantID: string; assignment: RoleAssignment };
	let entries = $state<Entry[]>(
		untrack(() =>
			(
				form?.draft?.entries ??
				data.snapshot.grants
					.filter(
						(grant) =>
							!grant.managed && editableRole(data.access, data.details[grant.roleID], isAudience)
					)
					.map((grant) => ({ grantID: grant.id, assignment: grantAssignment(grant) }))
			).map((entry, key) => ({ ...structuredClone(entry), key }))
		)
	);
	let nextKey = entries.length;
	let removed = $state(untrack(() => [...(form?.draft?.removed ?? [])]));
	let revokeReason = $state(untrack(() => form?.draft?.revokeReason ?? ''));
	let selectedRole = $state('');
	let submitting = $state(false);
	let errors = $state.raw<{ message: string }[]>([]);
	const readOnly = $derived(submitting || !!form?.stale);
	const catalogue = $derived(
		$TeamAccessRoles.data?.accessRoles.nodes.filter((role) =>
			canEditRole(data.access, role, isAudience)
		) ?? []
	);
	const available = $derived(
		catalogue.filter(
			(role) => !entries.some((entry) => !entry.grantID && entry.assignment.roleID === role.id)
		)
	);
	const terms = $derived(
		entries.map(({ grantID, assignment }) => {
			const original = grants.get(grantID);
			const role =
				catalogue.find(({ id }) => id === assignment.roleID) ??
				editableRole(data.access, data.details[assignment.roleID], isAudience);
			return {
				role,
				condition: assignmentCondition(assignment),
				expiry: original ? editedExpiry(assignment, original) : assignmentExpiry(assignment)
			};
		})
	);
	const changed = $derived(
		removed.length > 0 ||
			entries.some(({ grantID }, index) => {
				const original = grants.get(grantID);
				const { condition, expiry } = terms[index];
				return (
					!original ||
					condition.condition !== original.condition ||
					expiry.expiresAt?.getTime() !== original.expiresAt?.getTime()
				);
			})
	);
	const canSave = $derived(
		!readOnly &&
			changed &&
			(removed.length === 0 || revokeReason.trim()) &&
			terms.every(({ role, condition, expiry }) => role && !condition.error && !expiry.error)
	);

	function addRole() {
		if (!available.some(({ id }) => id === selectedRole)) return;
		entries.push({ key: nextKey++, grantID: '', assignment: newRoleAssignment(selectedRole) });
		selectedRole = '';
	}

	function remove(entry: Entry, index: number) {
		if (entry.grantID) removed.push(entry.grantID);
		entries.splice(index, 1);
	}

	function undoRemovals() {
		for (const id of removed) {
			const original = grants.get(id);
			if (original)
				entries.push({ key: nextKey++, grantID: id, assignment: grantAssignment(original) });
		}
		removed = [];
		revokeReason = '';
	}

	async function loadMoreRoles() {
		errors = [];
		try {
			await TeamAccessRoles.loadNextPage();
		} catch {
			errors = [{ message: 'Unable to load more roles. Try again.' }];
		}
	}
</script>

<form
	method="POST"
	class="recipient-editor"
	use:enhance={({ cancel }) => {
		if (!canSave) {
			cancel();
			return;
		}
		submitting = true;
		return async ({ update }) => {
			try {
				await update();
			} finally {
				submitting = false;
			}
		};
	}}
>
	<Heading as="h2" size="small">{data.recipient.name || recipient}</Heading>
	{#if data.recipient.name && data.recipient.name !== recipient}
		<BodyShort>{recipient}</BodyShort>
	{/if}
	<BodyShort>
		{isAudience
			? 'Changes apply to everyone in this group and only to roles assigned directly on this team.'
			: 'Changes apply only to roles assigned directly on this team.'}
	</BodyShort>
	{#if form?.message}<Alert variant="error">{form.message}</Alert>{/if}
	<GraphErrors errors={data.detailErrors} />
	<GraphErrors errors={$TeamAccessRoles.errors} />
	<GraphErrors {errors} />
	<input type="hidden" name="revision" value={data.snapshot.revision} />
	{#each removed as id (id)}
		<input type="hidden" name="removeGrantID" value={id} />
	{/each}

	<section class="grants" aria-labelledby={`${uid}-roles`}>
		<Heading as="h3" size="xsmall" id={`${uid}-roles`}>Editable roles</Heading>
		{#each entries as entry, index (entry.key)}
			{const term = $derived(terms[index])}
			{#if term.role}
				<div class="grant-editor">
					<input type="hidden" name="grantID" value={entry.grantID} />
					<RoleAssignmentEditor
						bind:assignment={entries[index].assignment}
						role={term.role}
						{index}
						environments={data.environments}
						condition={term.condition}
						expiry={term.expiry}
						disabled={readOnly}
					/>
					<Button
						type="button"
						variant="tertiary"
						size="small"
						icon={TrashIcon}
						ariaLabel={`Remove ${term.role.name}`}
						disabled={readOnly}
						onclick={() => remove(entry, index)}
					>
						Remove
					</Button>
				</div>
			{:else}
				<Alert variant="warning">A selected role is unavailable.</Alert>
				<Button
					type="button"
					variant="tertiary"
					onclick={() => remove(entry, index)}
					disabled={readOnly}
				>
					Remove selection
				</Button>
			{/if}
		{:else}
			<BodyShort>No editable roles selected.</BodyShort>
		{/each}
	</section>

	{#if locked.length}
		<section class="grants" aria-labelledby={`${uid}-locked`}>
			<Heading as="h3" size="xsmall" id={`${uid}-locked`}>Read-only roles</Heading>
			<BodyShort>These roles will not be changed.</BodyShort>
			<div class="actions">
				{#each locked as grant (grant.id)}
					{const role = $derived(data.details[grant.roleID])}
					<Tag size="small">
						{role?.__typename === 'AccessRole' ? role.name : 'Role unavailable'}
					</Tag>
				{/each}
			</div>
		</section>
	{/if}

	{#if available.length}
		<div class="add-role">
			<Select
				label="Choose a role"
				value={selectedRole}
				onchange={(event) => (selectedRole = event.currentTarget.value)}
				disabled={readOnly}
			>
				<option value="">Select a role</option>
				{#each available as role (role.id)}
					<option value={role.id}>{role.name}</option>
				{/each}
			</Select>
			<Button
				type="button"
				variant="secondary"
				icon={PlusIcon}
				onclick={addRole}
				disabled={readOnly || !selectedRole}
			>
				Add role
			</Button>
		</div>
	{/if}
	{#if $TeamAccessRoles.data?.accessRoles.pageInfo.hasNextPage && !form?.stale}
		<div>
			<Button
				type="button"
				variant="tertiary"
				disabled={readOnly || $TeamAccessRoles.fetching}
				onclick={loadMoreRoles}
			>
				Load more available roles
			</Button>
		</div>
	{/if}
	{#if removed.length}
		<div class="grants">
			<TextField
				label="Reason for removing roles"
				name="revokeReason"
				bind:value={revokeReason}
				description={`${removed.length} ${removed.length === 1 ? 'grant' : 'grants'} will be removed when you save.`}
				required
				disabled={readOnly}
			/>
			<div>
				<Button type="button" variant="tertiary" disabled={readOnly} onclick={undoRemovals}>
					Undo removals
				</Button>
			</div>
		</div>
	{/if}
	<div class="actions">
		{#if form?.stale}
			<Button
				as="a"
				href={recipientRolesPath(data.teamSlug, data.recipient.id)}
				data-sveltekit-reload
			>
				Reload roles
			</Button>
		{:else}
			<Button type="submit" disabled={!canSave} loading={submitting}>Save changes</Button>
		{/if}
		<Button as="a" href={accessRolesPath(data.teamSlug)} variant="tertiary">Cancel</Button>
	</div>
</form>

<style>
	.recipient-editor,
	.grants,
	.grant-editor {
		display: grid;
		gap: var(--nais-space-12);
	}
	.grants {
		margin-block: var(--nais-space-8);
	}
	.grant-editor > :global(button) {
		justify-self: start;
	}
	.actions,
	.add-role {
		display: flex;
		flex-wrap: wrap;
		gap: var(--nais-space-8);
	}
	.add-role {
		align-items: end;
	}
</style>
