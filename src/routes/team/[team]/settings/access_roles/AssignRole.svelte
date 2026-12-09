<script lang="ts">
	import { enhance } from '$app/forms';
	import { tick, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import type {
		TeamAccessPermissionsStore,
		TeamAccessRolesStore,
		TeamAccessRoles$result,
		TeamAccessUsersStore,
		TeamAccessTeamServiceAccountsStore,
		TeamAccessServiceAccountsStore,
		TenantAccessRolesStore
	} from '$houdini';
	import { PlusIcon } from '#lib/icons/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import {
		Alert,
		BodyShort,
		Button,
		Heading,
		Select,
		Table,
		Tag,
		Tbody,
		Td,
		Th,
		Thead,
		Tr
	} from '#lib/shadcn/ui/index.js';
	import { canManageRole, hasApproval, isManualRole } from './conditions';
	import {
		assignmentCondition,
		assignmentExpiry,
		newRoleAssignment,
		type AssignmentResult,
		type RoleAssignment
	} from './assignment';
	import { isTenantGrantAudience } from './grantAudience';
	import RecipientPicker from './RecipientPicker.svelte';
	import RoleAssignmentEditor from './RoleAssignmentEditor.svelte';
	import RoleAssignmentInputs from './RoleAssignmentInputs.svelte';
	import RoleGrantPanel from './RoleGrantPanel.svelte';
	import {
		loadRecipientGrants,
		loadTeamRecipientGrants,
		type RecipientGrantSnapshot
	} from './recipientGrants';
	import { accessRolesPath } from './teamGrant';

	let {
		team,
		callerID,
		TeamAccessPermissions,
		TeamAccessRoles,
		TeamAccessUsers,
		TeamAccessTeamServiceAccounts,
		formData
	}: {
		team?: string;
		callerID: string;
		TeamAccessPermissions: TeamAccessPermissionsStore;
		TeamAccessRoles: TeamAccessRolesStore | TenantAccessRolesStore;
		TeamAccessUsers: TeamAccessUsersStore;
		TeamAccessTeamServiceAccounts:
			TeamAccessTeamServiceAccountsStore | TeamAccessServiceAccountsStore;
		formData?: AssignmentResult | null;
	} = $props();

	const uid = $props.id();
	let recipientID = $derived(formData?.recipientID ?? '');
	let assignments = $state(untrack(() => structuredClone(formData?.assignments ?? [])));
	let editorOpen = $state(false);
	let editing = $state(false);
	let draft = $state<RoleAssignment | null>(null);
	let editorTrigger: HTMLElement | null = null;
	let submitting = $state(false);
	let catalogueErrors = $state.raw<{ message: string }[]>([]);
	let grantState = $state.raw<{
		recipientID: string;
		teamSlug?: string;
		callerID: string;
		snapshot?: RecipientGrantSnapshot;
		loading: boolean;
		error?: string;
	} | null>(
		untrack(() =>
			formData?.grantSnapshot
				? {
						recipientID: formData.recipientID,
						teamSlug: team,
						callerID,
						snapshot: formData.grantSnapshot,
						loading: false
					}
				: null
		)
	);
	const currentGrants = $derived(
		grantState?.recipientID === recipientID &&
			grantState.teamSlug === team &&
			grantState.callerID === callerID
			? grantState
			: null
	);
	const categoryLabels: Record<string, string> = {
		TEAM_ACCESS: 'Team access',
		RESOURCE_ACCESS: 'Resource access',
		CREDENTIALS_AND_AUTOMATION: 'Credentials and automation',
		ADMINISTRATION: 'Administration',
		CUSTOM: 'Custom roles',
		MANAGED_BY_NAIS: 'Managed by Nais'
	};
	type Role = TeamAccessRoles$result['accessRoles']['edges'][number]['node'];
	const catalogue = $derived(
		($TeamAccessRoles.data?.accessRoles.edges ?? [])
			.map(({ node }) => node)
			.filter((role) => isManualRole(role, team))
	);
	const hasMoreRoles = $derived($TeamAccessRoles.data?.accessRoles.pageInfo.hasNextPage ?? false);
	const available = $derived(
		catalogue.filter(({ id }) => !assignments.some(({ roleID }) => roleID === id))
	);
	const roleGroups = $derived.by(() => {
		const groups = new SvelteMap<string, Role[]>();
		for (const role of available) {
			const roles = groups.get(role.category) ?? [];
			roles.push(role);
			groups.set(role.category, roles);
		}
		const categories = Object.keys(categoryLabels);
		const order = (category: string) => {
			const index = categories.indexOf(category);
			return index < 0 ? categories.length : index;
		};
		return [...groups]
			.map(([category, roles]) => ({
				category,
				label: categoryLabels[category] ?? category,
				roles
			}))
			.sort((a, b) => order(a.category) - order(b.category));
	});
	const environments = $derived(
		$TeamAccessRoles.data && 'team' in $TeamAccessRoles.data
			? $TeamAccessRoles.data.team.environments.map((entry) => entry.environment.name)
			: []
	);
	let validationTime = $state(Date.now());
	const terms = $derived(
		assignments.map((assignment) => ({
			role: findRole(assignment.roleID),
			condition: assignmentCondition(assignment),
			expiry: assignmentExpiry(assignment, validationTime)
		}))
	);
	const freshPermissions = $derived(
		$TeamAccessPermissions.data?.me.id === callerID &&
			($TeamAccessPermissions.variables?.team ?? undefined) === team &&
			!$TeamAccessPermissions.fetching &&
			!$TeamAccessPermissions.errors?.length
	);
	const canManage = $derived(
		freshPermissions &&
			hasApproval($TeamAccessPermissions.data, 'iam.bindings.read') &&
			(hasApproval($TeamAccessPermissions.data, 'iam.bindings.manage') ||
				hasApproval($TeamAccessPermissions.data, 'iam.bindings.manage_admins'))
	);
	const catalogueReady = $derived(
		(!team ||
			($TeamAccessRoles.variables &&
				'team' in $TeamAccessRoles.variables &&
				$TeamAccessRoles.variables.team === team)) &&
			!$TeamAccessRoles.fetching &&
			!$TeamAccessRoles.errors?.length
	);
	const draftRole = $derived(draft ? findRole(draft.roleID) : undefined);
	const draftCondition = $derived(draft ? assignmentCondition(draft) : null);
	const draftExpiry = $derived(draft ? assignmentExpiry(draft, validationTime) : null);
	const canApplyDraft = $derived(
		!!draftRole &&
			canAssign(draftRole) &&
			catalogueReady &&
			!!draftCondition &&
			!!draftExpiry &&
			!draftCondition.error &&
			!draftExpiry.error
	);
	const canSubmit = $derived(
		canManage &&
			assignments.length > 0 &&
			recipientID &&
			currentGrants?.snapshot &&
			!currentGrants.loading &&
			!currentGrants.error &&
			terms.every(
				({ role, condition, expiry }) =>
					role && canAssign(role) && !condition.error && !expiry.error
			) &&
			!editorOpen &&
			!submitting &&
			catalogueReady
	);
	const dateTimeFormat = new Intl.DateTimeFormat('en-GB', {
		dateStyle: 'medium',
		timeStyle: 'short',
		timeZone: 'UTC'
	});

	function findRole(roleID: string) {
		return catalogue.find(({ id }) => id === roleID);
	}

	function canAssign(role: Role) {
		return (
			canManage &&
			canManageRole(
				$TeamAccessPermissions.data,
				role,
				team,
				!team && isTenantGrantAudience(recipientID)
			)
		);
	}

	function openEditor(trigger: HTMLElement, assignment?: RoleAssignment) {
		editorTrigger = trigger;
		editing = !!assignment;
		validationTime = Date.now();
		draft = assignment ? $state.snapshot(assignment) : null;
		catalogueErrors = [];
		editorOpen = true;
	}

	function applyDraft() {
		validationTime = Date.now();
		if (!draft || !canApplyDraft) return;
		const assignment = $state.snapshot(draft);
		const index = assignments.findIndex(({ roleID }) => roleID === assignment.roleID);
		if (index === -1) assignments.push(assignment);
		else assignments[index] = assignment;
		editorOpen = false;
	}

	async function removeRole(roleID: string) {
		assignments = assignments.filter((assignment) => assignment.roleID !== roleID);
		await tick();
		const add = document.getElementById(`${uid}-add-role`);
		(add instanceof HTMLButtonElement && !add.disabled
			? add
			: document.getElementById(`${uid}-roles`)
		)?.focus();
	}

	function changeRecipient(id: string) {
		assignments = [];
		void loadGrants(id);
	}

	async function loadGrants(id: string) {
		if (!id) {
			grantState = null;
			return;
		}
		const pending = { recipientID: id, teamSlug: team, callerID, loading: true };
		grantState = pending;
		try {
			const snapshot =
				!pending.teamSlug && isTenantGrantAudience(id)
					? {
							...(await loadTeamRecipientGrants({ audience: id }, undefined)),
							recipientID: id
						}
					: await loadRecipientGrants(id, pending.teamSlug);
			if (grantState !== pending) return;
			grantState = { ...pending, snapshot, loading: false };
		} catch (error) {
			if (grantState !== pending) return;
			grantState = {
				...pending,
				loading: false,
				error: error instanceof Error ? error.message : 'Unable to load current assignments.'
			};
		}
	}

	async function loadMoreRoles() {
		catalogueErrors = [];
		try {
			await TeamAccessRoles.loadNextPage();
		} catch (error) {
			catalogueErrors = [
				{ message: error instanceof Error ? error.message : 'Unable to load more roles.' }
			];
		}
	}
</script>

<form
	method="POST"
	class="grant-form"
	use:enhance={({ cancel }) => {
		validationTime = Date.now();
		if (!canSubmit) {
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
	{#if formData?.error}<Alert variant="error">{formData.error}</Alert>{/if}
	<input type="hidden" name="expectedRevision" value={currentGrants?.snapshot?.revision ?? ''} />
	<section aria-labelledby={`${uid}-recipient`} class="recipient-section">
		<Heading as="h2" size="small" id={`${uid}-recipient`}>Assigned to</Heading>
		{#if !recipientID}
			<BodyShort>
				{team
					? 'Choose who should get access to this team.'
					: 'Choose who should get access at tenant scope.'}
			</BodyShort>
		{/if}
		<RecipientPicker
			{team}
			{callerID}
			{TeamAccessUsers}
			{TeamAccessTeamServiceAccounts}
			{formData}
			bind:recipientID
			onrecipientchange={changeRecipient}
			hasDraft={assignments.length > 0}
			disabled={submitting}
		/>
		{#if recipientID}
			{#if currentGrants?.loading}
				<BodyShort role="status">Checking existing assignments…</BodyShort>
			{:else if currentGrants?.snapshot}
				<BodyShort role="status">
					Existing role assignments{team ? ' and team membership' : ''} won’t change.
				</BodyShort>
			{:else}
				{#if currentGrants?.error}<Alert variant="error">{currentGrants.error}</Alert>{/if}
				<Button type="button" variant="secondary" onclick={() => loadGrants(recipientID)}>
					Reload assignments
				</Button>
			{/if}
		{/if}
	</section>
	{#if recipientID}
		<section aria-labelledby={`${uid}-roles`} class="form-section">
			<div class="section-header">
				<Heading as="h2" size="small" id={`${uid}-roles`} tabindex={-1}>Roles to assign</Heading>
				<Button
					id={`${uid}-add-role`}
					type="button"
					variant="secondary"
					size="small"
					icon={PlusIcon}
					disabled={submitting ||
						!canManage ||
						!catalogueReady ||
						(!available.some(canAssign) && !hasMoreRoles)}
					onclick={(event: MouseEvent & { currentTarget: HTMLButtonElement }) =>
						openEditor(event.currentTarget)}
				>
					Add role
				</Button>
			</div>
			<GraphErrors errors={$TeamAccessRoles.errors} />
			{#if assignments.length}
				{#if terms.some(({ role }) => !role)}
					<Alert variant="warning">
						A selected role is no longer available. Remove it to continue.
					</Alert>
				{:else if terms.some(({ role }) => role && !canAssign(role))}
					<Alert variant="warning">
						Permission to assign all selected roles has not been approved.
					</Alert>
				{/if}
				{#each assignments as assignment, index (assignment.roleID)}
					{#if terms[index].role}
						<RoleAssignmentInputs {assignment} {index} />
					{/if}
				{/each}
				<div class="table-scroll">
					<Table size="small" aria-labelledby={`${uid}-roles`}>
						<Thead>
							<Tr>
								<Th scope="col">Role</Th>
								<Th scope="col">Scope</Th>
								<Th scope="col">Expires (UTC)</Th>
								<Th scope="col" align="right">Actions</Th>
							</Tr>
						</Thead>
						<Tbody>
							{#each assignments as assignment, index (assignment.roleID)}
								{const { role, condition, expiry } = $derived(terms[index])}
								{const name = $derived(role?.name ?? 'Unavailable role')}
								<Tr>
									<Th scope="row">{name}</Th>
									<Td>
										{#if condition.error}
											{condition.error}
										{:else if assignment.conditionMode === 'advanced'}
											<Tag size="small" variant="info">Custom rule</Tag>
										{:else if assignment.conditionMode === 'guided'}
											{#if assignment.environments.length}
												<div>Environments: {assignment.environments.join(', ')}</div>
											{/if}
											{#if assignment.labels.length}
												<div>
													Labels: {assignment.labels
														.map(({ key, value }) => `${key.trim()} = ${JSON.stringify(value)}`)
														.join(', ')}
												</div>
											{/if}
										{:else}
											{team ? 'All team resources' : 'No restrictions'}
										{/if}
									</Td>
									<Td>
										{#if expiry.expiresAt}
											<time datetime={expiry.expiresAt.toISOString()}>
												{dateTimeFormat.format(expiry.expiresAt)}
											</time>
										{:else}
											{expiry.error ?? 'Never'}
										{/if}
									</Td>
									<Td align="right">
										<div class="row-actions">
											{#if role}
												<Button
													type="button"
													variant="tertiary"
													size="small"
													ariaLabel={`Edit ${name}`}
													disabled={submitting || !canAssign(role)}
													onclick={(event: MouseEvent & { currentTarget: HTMLButtonElement }) =>
														openEditor(event.currentTarget, assignment)}
												>
													Edit
												</Button>
											{/if}
											<Button
												type="button"
												variant="tertiary"
												size="small"
												ariaLabel={`Remove ${name}`}
												disabled={submitting}
												onclick={() => removeRole(assignment.roleID)}
											>
												Remove
											</Button>
										</div>
									</Td>
								</Tr>
							{/each}
						</Tbody>
					</Table>
				</div>
			{:else if catalogueReady && !available.some(canAssign) && !hasMoreRoles}
				<BodyShort>
					No roles are available for you to assign {team ? 'on this team' : 'at tenant scope'}.
				</BodyShort>
			{:else}
				<BodyShort>No roles added yet. Add a role to set its scope and optional expiry.</BodyShort>
			{/if}
		</section>
	{/if}
	{#if !canManage}
		<Alert variant="warning">Permission to assign roles has not been approved.</Alert>
	{/if}
	<div class="save-bar">
		{#if recipientID}
			<BodyShort aria-live="polite">
				{assignments.length}
				{assignments.length === 1 ? 'role' : 'roles'} to assign
			</BodyShort>
		{/if}
		<div class="form-actions">
			<Button as="a" href={accessRolesPath(team)} variant="tertiary">Cancel</Button>
			{#if recipientID}
				<Button type="submit" disabled={!canSubmit} loading={submitting}>
					{assignments.length > 1 ? 'Assign roles' : 'Assign role'}
				</Button>
			{/if}
		</div>
	</div>
</form>

<RoleGrantPanel
	bind:open={editorOpen}
	heading={editing ? `Edit ${draftRole?.name ?? 'role'}` : 'Add role'}
	onclose={() => {
		if (editorTrigger instanceof HTMLButtonElement && editorTrigger.disabled) {
			document.getElementById(`${uid}-roles`)?.focus();
		} else {
			editorTrigger?.focus();
		}
	}}
>
	{#snippet footer()}
		<Button type="button" variant="tertiary" onclick={() => (editorOpen = false)}>Cancel</Button>
		<Button type="button" disabled={!canApplyDraft} onclick={applyDraft}>
			{editing ? 'Apply to draft' : 'Add to draft'}
		</Button>
	{/snippet}
	{#if !editing}
		<Select
			label="Choose a role"
			value={draft?.roleID ?? ''}
			disabled={!catalogueReady}
			onchange={(event) => {
				const role = available.find(({ id }) => id === event.currentTarget.value);
				draft = role && canAssign(role) ? newRoleAssignment(role.id) : null;
			}}
		>
			<option value="">Select a role</option>
			{#each roleGroups as group (group.category)}
				<optgroup label={group.label}>
					{#each group.roles as role (role.id)}
						<option value={role.id} disabled={!canAssign(role)}>
							{role.name}{canAssign(role) ? '' : ' (permission required)'}
						</option>
					{/each}
				</optgroup>
			{/each}
		</Select>
		{#if hasMoreRoles}
			<Button
				type="button"
				variant="tertiary"
				onclick={loadMoreRoles}
				disabled={$TeamAccessRoles.fetching}
			>
				Load more available roles
			</Button>
		{/if}
	{/if}
	<GraphErrors errors={$TeamAccessRoles.errors} />
	<GraphErrors errors={catalogueErrors} />
	{#if draft && draftRole && draftCondition && draftExpiry}
		{#key draft.roleID}
			<RoleAssignmentEditor
				bind:assignment={draft}
				role={draftRole}
				index={0}
				{environments}
				tenant={!team}
				condition={draftCondition}
				expiry={draftExpiry}
				disabled={!canAssign(draftRole)}
				fieldsOnly
			/>
		{/key}
	{/if}
</RoleGrantPanel>

<style>
	.grant-form {
		display: grid;
		gap: var(--nais-space-24);
		min-width: 0;
	}
	.form-section,
	.recipient-section {
		display: grid;
		gap: var(--nais-space-12);
		min-width: 0;
	}
	.recipient-section {
		max-width: var(--sh-modal-max-width);
	}
	.recipient-section > :global(button) {
		justify-self: start;
	}
	.section-header,
	.save-bar,
	.row-actions,
	.form-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--nais-space-8);
	}
	.section-header,
	.save-bar {
		justify-content: space-between;
	}
	.form-section {
		overflow-wrap: anywhere;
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
	@media (max-width: 767px) {
		.form-section :global(.sh-table--small) :global(:is(th, td)) {
			padding-inline: var(--nais-space-4);
		}
	}
</style>
