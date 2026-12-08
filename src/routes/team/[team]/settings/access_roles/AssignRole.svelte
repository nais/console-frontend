<script lang="ts">
	import { enhance } from '$app/forms';
	import { untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import type {
		TeamAccessPermissionsStore,
		TeamAccessRolesStore,
		TeamAccessRoles$result,
		TeamAccessUsersStore,
		TeamAccessTeamServiceAccountsStore
	} from '$houdini';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { Alert, BodyShort, Button, Checkbox, Heading, ReadMore } from '#lib/shadcn/ui/index.js';
	import { grantManagementPermission, hasApproval, isManualTeamRole } from './conditions';
	import {
		assignmentCondition,
		assignmentExpiry,
		newRoleAssignment,
		type AssignmentResult
	} from './assignment';
	import RecipientPicker from './RecipientPicker.svelte';
	import RoleAssignmentEditor from './RoleAssignmentEditor.svelte';
	import { loadRecipientGrants, type RecipientGrantSnapshot } from './recipientGrants';

	let {
		team,
		callerID,
		TeamAccessPermissions,
		TeamAccessRoles,
		TeamAccessUsers,
		TeamAccessTeamServiceAccounts,
		formData
	}: {
		team: string;
		callerID: string;
		TeamAccessPermissions: TeamAccessPermissionsStore;
		TeamAccessRoles: TeamAccessRolesStore;
		TeamAccessUsers: TeamAccessUsersStore;
		TeamAccessTeamServiceAccounts: TeamAccessTeamServiceAccountsStore;
		formData?: AssignmentResult | null;
	} = $props();

	const uid = $props.id();
	let recipientID = $derived(formData?.recipientID ?? '');
	let assignments = $state(
		untrack(() =>
			(formData?.assignments ?? []).map((assignment) => ({
				...assignment,
				environments: [...assignment.environments],
				labels: assignment.labels.map((label) => ({ ...label }))
			}))
		)
	);
	let submitting = $state(false);
	let errors = $state.raw<{ message: string }[]>([]);
	let grantState = $state.raw<{
		recipientID: string;
		teamSlug: string;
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
	const roleGroups = $derived.by(() => {
		const groups = new SvelteMap<string, TeamAccessRoles$result['accessRoles']['nodes']>();
		for (const role of $TeamAccessRoles.data?.accessRoles.nodes ?? []) {
			if (!isManualTeamRole(role)) continue;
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
	const selectedRoles = $derived(
		($TeamAccessRoles.data?.accessRoles.nodes ?? []).filter(
			(role) =>
				assignments.some((assignment) => assignment.roleID === role.id) && isManualTeamRole(role)
		)
	);
	const environments = $derived(
		$TeamAccessRoles.data?.team.environments.map((entry) => entry.environment.name) ?? []
	);
	let validationTime = $state(Date.now());
	const terms = $derived(
		assignments.map((assignment) => ({
			condition: assignmentCondition(assignment),
			expiry: assignmentExpiry(assignment, validationTime)
		}))
	);
	const freshPermissions = $derived(
		$TeamAccessPermissions.data?.me.id === callerID &&
			$TeamAccessPermissions.variables?.team === team &&
			!$TeamAccessPermissions.fetching &&
			!$TeamAccessPermissions.errors?.length
	);
	const canManage = $derived(
		freshPermissions &&
			hasApproval($TeamAccessPermissions.data, 'iam.bindings.read') &&
			(selectedRoles.length
				? selectedRoles.every((role) =>
						hasApproval($TeamAccessPermissions.data, grantManagementPermission(role))
					)
				: hasApproval($TeamAccessPermissions.data, 'iam.bindings.manage') ||
					hasApproval($TeamAccessPermissions.data, 'iam.bindings.manage_admins'))
	);
	const canSubmit = $derived(
		canManage &&
			assignments.length > 0 &&
			selectedRoles.length === assignments.length &&
			recipientID &&
			currentGrants?.snapshot &&
			!currentGrants.loading &&
			!currentGrants.error &&
			terms.every(({ condition, expiry }) => !condition.error && !expiry.error) &&
			!submitting &&
			$TeamAccessRoles.variables?.team === team &&
			!$TeamAccessRoles.fetching &&
			!$TeamAccessRoles.errors?.length
	);

	function toggleRole(roleID: string, checked: boolean) {
		if (!checked) {
			assignments = assignments.filter((assignment) => assignment.roleID !== roleID);
		} else if (!assignments.some((assignment) => assignment.roleID === roleID)) {
			assignments.push(newRoleAssignment(roleID));
		}
	}

	async function loadGrants(id: string) {
		if (!id) {
			grantState = null;
			return;
		}
		const pending = { recipientID: id, teamSlug: team, callerID, loading: true };
		grantState = pending;
		try {
			const snapshot = await loadRecipientGrants(id, pending.teamSlug);
			if (grantState !== pending) return;
			grantState = { ...pending, snapshot, loading: false };
		} catch (error) {
			if (grantState !== pending) return;
			grantState = {
				...pending,
				loading: false,
				error: error instanceof Error ? error.message : 'Unable to load current grants.'
			};
		}
	}

	async function loadMoreRoles() {
		errors = [];
		try {
			await TeamAccessRoles.loadNextPage();
		} catch (error) {
			errors = [{ message: error instanceof Error ? error.message : 'Unable to load more roles.' }];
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
	<GraphErrors {errors} />
	<input type="hidden" name="expectedRevision" value={currentGrants?.snapshot?.revision ?? ''} />
	<section aria-labelledby={`${uid}-recipient`} class="form-section">
		<Heading as="h2" size="small" id={`${uid}-recipient`}>Recipient</Heading>
		<BodyShort>Choose a user or service account. This does not change team membership.</BodyShort>
		<RecipientPicker
			{team}
			{callerID}
			{TeamAccessUsers}
			{TeamAccessTeamServiceAccounts}
			{formData}
			bind:recipientID
			onrecipientchange={loadGrants}
			disabled={submitting}
		/>
		{#if recipientID}
			{#if currentGrants?.loading}
				<BodyShort role="status">Loading all current grants...</BodyShort>
			{:else if currentGrants?.snapshot}
				<BodyShort role="status">
					{currentGrants.snapshot.grants.filter((grant) => !grant.managed).length} existing manual grants
					will be kept, including their conditions and expiry dates. Managed grants will not be changed.
				</BodyShort>
			{:else}
				{#if currentGrants?.error}<Alert variant="error">{currentGrants.error}</Alert>{/if}
				<Button type="button" variant="secondary" onclick={() => loadGrants(recipientID)}>
					Reload current grants
				</Button>
			{/if}
		{/if}
	</section>
	<section aria-labelledby={`${uid}-role`} class="form-section">
		<Heading as="h2" size="small" id={`${uid}-role`}>Roles</Heading>
		<BodyShort>Select one or more roles, then configure each assignment below.</BodyShort>
		<GraphErrors errors={$TeamAccessRoles.errors} />
		{#if roleGroups.length}
			<ReadMore
				header={assignments.length ? 'Add or remove roles' : 'Choose roles'}
				defaultOpen={!assignments.length}
			>
				{#each roleGroups as group, index (group.category)}
					<section aria-labelledby={`${uid}-category-${index}`} class="role-category">
						<Heading as="h3" size="xsmall" id={`${uid}-category-${index}`}>{group.label}</Heading>
						{#each group.roles as role (role.id)}
							<Checkbox
								description={role.description}
								checked={assignments.some((assignment) => assignment.roleID === role.id)}
								disabled={submitting || $TeamAccessRoles.fetching}
								onchange={(event) => toggleRole(role.id, event.currentTarget.checked)}
							>
								{role.name}
							</Checkbox>
						{/each}
					</section>
				{/each}
			</ReadMore>
		{/if}
		{#if $TeamAccessRoles.data && !roleGroups.length}
			<BodyShort>No roles available for manual assignment to this team.</BodyShort>
		{/if}
		{#if $TeamAccessRoles.data?.accessRoles.pageInfo.hasNextPage}
			<Button
				type="button"
				variant="secondary"
				onclick={loadMoreRoles}
				disabled={$TeamAccessRoles.fetching || submitting}
			>
				Load more roles
			</Button>
		{/if}
	</section>
	{#if assignments.length}
		<section aria-labelledby={`${uid}-assignments`} class="form-section">
			<Heading as="h2" size="small" id={`${uid}-assignments`}>New assignments</Heading>
			{#each assignments as assignment, index (assignment.roleID)}
				{const role = $derived(selectedRoles.find((role) => role.id === assignment.roleID))}
				{#if role}
					<RoleAssignmentEditor
						bind:assignment={assignments[index]}
						{role}
						{index}
						{environments}
						condition={terms[index].condition}
						expiry={terms[index].expiry}
						disabled={submitting}
					/>
				{/if}
			{/each}
			{#if selectedRoles.length !== assignments.length}
				<Alert variant="warning">
					A selected role is no longer available. Clear the selection and choose roles again.
				</Alert>
			{/if}
			<Button
				type="button"
				variant="tertiary"
				disabled={submitting}
				onclick={() => (assignments = [])}
			>
				Clear selected roles
			</Button>
		</section>
	{/if}
	{#if !canManage}
		<Alert variant="warning">Permission to assign all selected roles has not been approved.</Alert>
	{/if}
	<div class="form-actions">
		<Button type="submit" disabled={!canSubmit} loading={submitting}>Assign roles</Button>
		<Button as="a" href={`/team/${team}/settings/access_roles`} variant="tertiary">Cancel</Button>
	</div>
</form>

<style>
	.grant-form {
		display: grid;
		gap: var(--nais-space-32);
	}
	.form-section {
		display: grid;
		gap: var(--nais-space-16);
		min-width: 0;
	}
	.form-section + .form-section {
		border-top: var(--sh-border-width) solid var(--border);
		padding-top: var(--nais-space-24);
	}
	.form-section :global(button) {
		justify-self: start;
	}
	.role-category {
		display: grid;
		gap: var(--nais-space-16);
		padding-block: var(--nais-space-12);
	}
	.form-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--nais-space-8);
	}
</style>
