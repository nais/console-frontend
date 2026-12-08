<script lang="ts">
	import { enhance } from '$app/forms';
	import { PlusIcon } from '#lib/icons/index.js';
	import {
		Alert,
		BodyShort,
		Button,
		Heading,
		Modal,
		Select,
		Table,
		Tag,
		Tbody,
		Td,
		TextField,
		Th,
		Thead,
		Tr
	} from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { untrack } from 'svelte';
	import {
		assignmentCondition,
		assignmentExpiry,
		assignmentField,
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
		untrack(() => {
			const editable = data.snapshot.grants
				.filter((grant) => !locked.includes(grant))
				.map((grant) => ({ grantID: grant.id, assignment: grantAssignment(grant) }));
			const draft = form?.draft;
			return (
				draft
					? [...draft.entries, ...editable.filter(({ grantID }) => draft.removed.includes(grantID))]
					: editable
			).map((entry, key) => ({ ...structuredClone(entry), key }));
		})
	);
	let nextKey = untrack(() => entries.length);
	let removed = $state(untrack(() => [...(form?.draft?.removed ?? [])]));
	let revokeReason = $state(untrack(() => form?.draft?.revokeReason ?? ''));
	let editorOpen = $state(false);
	let editingKey = $state<number | null>(null);
	let draft = $state<RoleAssignment | null>(null);
	let editorTrigger: HTMLElement | null = null;
	let submitting = $state(false);
	let catalogueErrors = $state.raw<{ message: string }[]>([]);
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
	const hasMoreRoles = $derived($TeamAccessRoles.data?.accessRoles.pageInfo.hasNextPage ?? false);
	const editedEntry = $derived(entries.find(({ key }) => key === editingKey));
	const original = $derived(editedEntry ? grants.get(editedEntry.grantID) : undefined);
	const draftRole = $derived(draft ? findRole(draft.roleID) : undefined);
	const draftCondition = $derived(draft ? assignmentCondition(draft) : null);
	const draftExpiry = $derived(draft ? expiryFor(draft, original) : null);
	const canApplyDraft = $derived(
		!readOnly &&
			!!draftRole &&
			!!draftCondition &&
			!!draftExpiry &&
			!draftCondition.error &&
			!draftExpiry.error
	);
	const terms = $derived(
		entries.map(({ grantID, assignment }) => {
			const original = grants.get(grantID);
			const condition = assignmentCondition(assignment);
			const expiry = expiryFor(assignment, original);
			return {
				role: findRole(assignment.roleID),
				condition,
				expiry,
				isRemoved: removed.includes(grantID),
				isEdited:
					!!original &&
					(condition.condition !== original.condition ||
						expiry.expiresAt?.getTime() !== original.expiresAt?.getTime())
			};
		})
	);
	const activeEntries = $derived(entries.filter(({ grantID }) => !removed.includes(grantID)));
	const addedCount = $derived(entries.filter(({ grantID }) => !grantID).length);
	const editedCount = $derived(
		terms.filter(({ isEdited, isRemoved }) => isEdited && !isRemoved).length
	);
	const summary = $derived(
		[
			addedCount ? `${addedCount} added` : '',
			editedCount ? `${editedCount} edited` : '',
			removed.length ? `${removed.length} to remove` : ''
		]
			.filter(Boolean)
			.join(' · ')
	);
	const canSave = $derived(
		!readOnly &&
			!!summary &&
			(removed.length === 0 || revokeReason.trim()) &&
			terms.every(
				({ role, condition, expiry, isRemoved }) =>
					isRemoved || (role && !condition.error && !expiry.error)
			)
	);
	const dateFormat = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
	const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
		dateStyle: 'medium',
		timeStyle: 'long',
		timeZone: 'UTC'
	});

	function findRole(roleID: string) {
		return (
			catalogue.find(({ id }) => id === roleID) ??
			editableRole(data.access, data.details[roleID], isAudience)
		);
	}

	function expiryFor(
		assignment: RoleAssignment,
		grant: (typeof data.snapshot.grants)[number] | undefined
	) {
		return grant ? editedExpiry(assignment, grant) : assignmentExpiry(assignment);
	}

	function openEditor(trigger: HTMLElement, entry?: Entry) {
		editorTrigger = trigger;
		editingKey = entry?.key ?? null;
		draft = entry ? $state.snapshot(entry.assignment) : null;
		catalogueErrors = [];
		editorOpen = true;
	}

	function applyDraft() {
		if (!draft || !canApplyDraft) return;
		const assignment = $state.snapshot(draft);
		if (editedEntry) {
			editedEntry.assignment = assignment;
		} else {
			entries.push({ key: nextKey++, grantID: '', assignment });
		}
		editorOpen = false;
	}

	function toggleRemoval(entry: Entry) {
		if (!entry.grantID) {
			entries = entries.filter(({ key }) => key !== entry.key);
		} else if (removed.includes(entry.grantID)) {
			removed = removed.filter((id) => id !== entry.grantID);
			if (!removed.length) revokeReason = '';
		} else {
			removed.push(entry.grantID);
		}
	}

	async function loadMoreRoles() {
		catalogueErrors = [];
		try {
			await TeamAccessRoles.loadNextPage();
		} catch {
			catalogueErrors = [{ message: 'Unable to load more roles. Try again.' }];
		}
	}
</script>

{#snippet expires(date: Date | null, incomplete = false)}
	{#if date}
		<time datetime={date.toISOString()} title={dateTimeFormat.format(date)}>
			{dateFormat.format(date)}
		</time>
	{:else}
		{incomplete ? 'Incomplete' : 'Never'}
	{/if}
{/snippet}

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
	<input type="hidden" name="revision" value={data.snapshot.revision} />
	{#each removed as id (id)}
		<input type="hidden" name="removeGrantID" value={id} />
	{/each}
	{#each activeEntries as { grantID, assignment, key }, index (key)}
		<input type="hidden" name="grantID" value={grantID} />
		<input type="hidden" name="roleID" value={assignment.roleID} />
		<input
			type="hidden"
			name={assignmentField(index, 'conditionMode')}
			value={assignment.conditionMode}
		/>
		{#if assignment.conditionMode === 'guided'}
			{#each assignment.environments as environment (environment)}
				<input type="hidden" name={assignmentField(index, 'environments')} value={environment} />
			{/each}
			{#each assignment.labels as label, labelIndex (labelIndex)}
				<input type="hidden" name={assignmentField(index, 'labelKey')} value={label.key} />
				<input type="hidden" name={assignmentField(index, 'labelValue')} value={label.value} />
			{/each}
		{:else if assignment.conditionMode === 'advanced'}
			<input
				type="hidden"
				name={assignmentField(index, 'advancedCondition')}
				value={assignment.advancedCondition}
			/>
		{/if}
		<input
			type="hidden"
			name={assignmentField(index, 'expiryMode')}
			value={assignment.expiryMode}
		/>
		{#if assignment.expiryMode === 'at'}
			<input type="hidden" name={assignmentField(index, 'timeZone')} value={assignment.timeZone} />
			<input
				type="hidden"
				name={assignmentField(index, 'localExpiry')}
				value={assignment.localExpiry}
			/>
		{/if}
	{/each}

	<section class="grant-list" aria-labelledby={`${uid}-roles`}>
		<div class="section-header">
			<Heading as="h3" size="xsmall" id={`${uid}-roles`}>
				Role grants ({activeEntries.length + locked.length})
			</Heading>
			<Button
				type="button"
				variant="secondary"
				size="small"
				icon={PlusIcon}
				onclick={(event: MouseEvent & { currentTarget: HTMLButtonElement }) =>
					openEditor(event.currentTarget)}
				disabled={readOnly || (!available.length && !hasMoreRoles)}
			>
				Add role
			</Button>
		</div>
		{#if entries.length || locked.length}
			<Table size="small" aria-labelledby={`${uid}-roles`}>
				<Thead>
					<Tr>
						<Th scope="col">Role</Th>
						<Th scope="col">Scope</Th>
						<Th scope="col">Expires (UTC)</Th>
						<Th scope="col" align="right">Actions</Th>
					</Tr>
				</Thead>
				{#if entries.length}
					<Tbody>
						{#each entries as entry, index (entry.key)}
							{const term = $derived(terms[index])}
							{const name = $derived(term.role?.name ?? 'Role unavailable')}
							<Tr>
								<Th scope="row">
									<div class="role-name">
										{name}
										{#if term.isRemoved}
											<Tag size="small">Pending removal</Tag>
										{:else if !entry.grantID}
											<Tag size="small">New</Tag>
										{:else if term.isEdited}
											<Tag size="small">Edited</Tag>
										{/if}
									</div>
								</Th>
								<Td id={`${uid}-scope-${entry.key}`}>
									{#if term.condition.error}
										Incomplete
									{:else if entry.assignment.conditionMode === 'advanced'}
										Custom rule
									{:else if entry.assignment.conditionMode === 'guided'}
										{#if entry.assignment.environments.length}
											<div>{entry.assignment.environments.join(', ')}</div>
										{/if}
										{#if entry.assignment.labels.length}
											<div>
												Labels: {entry.assignment.labels
													.map(({ key, value }) => `${key} = ${value}`)
													.join(', ')}
											</div>
										{/if}
									{:else}
										All team resources
									{/if}
								</Td>
								<Td id={`${uid}-expiry-${entry.key}`}>
									{@render expires(
										term.expiry.expiresAt ?? grants.get(entry.grantID)?.expiresAt ?? null,
										!!term.expiry.error
									)}
								</Td>
								<Td align="right">
									<div class="row-actions">
										{#if !term.isRemoved && term.role}
											<Button
												type="button"
												variant="tertiary"
												size="small"
												ariaLabel={`Edit ${name}`}
												aria-describedby={`${uid}-scope-${entry.key} ${uid}-expiry-${entry.key}`}
												disabled={readOnly}
												onclick={(event: MouseEvent & { currentTarget: HTMLButtonElement }) =>
													openEditor(event.currentTarget, entry)}
											>
												Edit
											</Button>
										{/if}
										<Button
											type="button"
											variant="tertiary"
											size="small"
											ariaLabel={term.isRemoved ? `Undo removal of ${name}` : `Remove ${name}`}
											aria-describedby={`${uid}-scope-${entry.key} ${uid}-expiry-${entry.key}`}
											disabled={readOnly}
											onclick={() => toggleRemoval(entry)}
										>
											{term.isRemoved ? 'Undo' : 'Remove'}
										</Button>
									</div>
								</Td>
							</Tr>
						{/each}
					</Tbody>
				{/if}
				{#if locked.length}
					<Tbody>
						<Tr>
							<Th scope="rowgroup" colspan={4}>Read-only grants · These will not be changed</Th>
						</Tr>
						{#each locked as grant (grant.id)}
							{const role = $derived(data.details[grant.roleID])}
							<Tr>
								<Th scope="row">
									{role?.__typename === 'AccessRole' ? role.name : 'Role unavailable'}
								</Th>
								<Td>{grant.condition ? 'Custom rule' : 'All team resources'}</Td>
								<Td>{@render expires(grant.expiresAt)}</Td>
								<Td align="right">{grant.managed ? 'Managed' : 'Not editable'}</Td>
							</Tr>
						{/each}
					</Tbody>
				{/if}
			</Table>
		{:else}
			<BodyShort>No roles assigned directly on this team.</BodyShort>
		{/if}
	</section>

	<div class="save-bar">
		{#if removed.length && !form?.stale}
			<TextField
				label="Reason for removing roles"
				name="revokeReason"
				bind:value={revokeReason}
				required
				disabled={readOnly}
			/>
		{/if}
		<div class="save-actions">
			<BodyShort aria-live="polite">{summary || 'No unsaved changes'}</BodyShort>
			<div class="actions">
				<Button as="a" href={accessRolesPath(data.teamSlug)} variant="tertiary">Cancel</Button>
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
			</div>
		</div>
	</div>
</form>

<Modal
	bind:open={editorOpen}
	header={{
		heading: editedEntry ? `Edit ${draftRole?.name ?? 'role'}` : 'Add role',
		size: 'small'
	}}
	class="grant-editor-panel"
	closeOnBackdropClick={false}
	onclose={() => editorTrigger?.focus()}
>
	{#snippet footer()}
		<Button type="button" variant="tertiary" onclick={() => (editorOpen = false)}>Cancel</Button>
		<Button type="button" disabled={!canApplyDraft} onclick={applyDraft}>
			{editingKey === null ? 'Add to draft' : 'Apply to draft'}
		</Button>
	{/snippet}
	{#if editorOpen}
		<div class="panel-fields">
			{#if editingKey === null}
				<Select
					label="Choose a role"
					value={draft?.roleID ?? ''}
					onchange={(event) => {
						const { value } = event.currentTarget;
						draft = available.some(({ id }) => id === value) ? newRoleAssignment(value) : null;
					}}
					disabled={readOnly}
				>
					<option value="">Select a role</option>
					{#each available as role (role.id)}
						<option value={role.id}>{role.name}</option>
					{/each}
				</Select>
				{#if hasMoreRoles}
					<Button
						type="button"
						variant="tertiary"
						disabled={readOnly || $TeamAccessRoles.fetching}
						onclick={loadMoreRoles}
					>
						Load more available roles
					</Button>
				{/if}
				<GraphErrors errors={$TeamAccessRoles.errors} />
				<GraphErrors errors={catalogueErrors} />
			{/if}
			{#if draft && draftRole && draftCondition && draftExpiry}
				{#key draft.roleID}
					<RoleAssignmentEditor
						bind:assignment={draft}
						role={draftRole}
						index={0}
						environments={data.environments}
						condition={draftCondition}
						expiry={draftExpiry}
						disabled={readOnly}
						fieldsOnly
					/>
				{/key}
			{/if}
		</div>
	{/if}
</Modal>

<style>
	.recipient-editor,
	.grant-list,
	.save-bar,
	.panel-fields {
		display: grid;
		gap: var(--nais-space-12);
	}
	.recipient-editor {
		min-width: 0;
	}
	.grant-list {
		overflow-wrap: anywhere;
	}
	.section-header,
	.save-actions,
	.role-name,
	.actions,
	.row-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--nais-space-8);
	}
	.section-header,
	.save-actions {
		justify-content: space-between;
	}
	.role-name {
		color: var(--foreground);
	}
	.row-actions {
		justify-content: flex-end;
		gap: var(--nais-space-2);
	}
	.save-bar {
		position: sticky;
		bottom: 0;
		z-index: 1;
		padding-block: var(--nais-space-8);
		border-top: var(--sh-border-width) solid var(--border);
		background: var(--background);
	}
	.panel-fields > :global(button) {
		justify-self: start;
	}
	:global(.grant-editor-panel.sh-modal) {
		position: fixed;
		inset: 0 0 0 auto;
		margin: 0;
		display: flex;
		flex-direction: column;
		max-width: var(--sh-modal-max-width);
		max-height: 100dvh;
		border-block: none;
		border-right: none;
		border-radius: 0;
		overflow: hidden;
	}
	:global(.grant-editor-panel .sh-modal__body) {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
	}
	@media (max-width: 767px) {
		:global(.grant-editor-panel.sh-modal) {
			max-width: none;
			border-left: none;
		}
		.grant-list :global(.sh-table--small) :global(:is(th, td)) {
			padding-inline: var(--nais-space-4);
		}
	}
</style>
