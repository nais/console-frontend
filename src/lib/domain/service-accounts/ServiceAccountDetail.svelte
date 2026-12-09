<script lang="ts">
	import { actionDisabledReason } from '#lib/domain/access/actionAccess.js';
	import { goto } from '$app/navigation';
	import {
		graphql,
		type ResourceActivityCardServiceAccountFragment,
		type ServiceAccountAuthenticationFragment,
		type ServiceAccountRolesFragment
	} from '$houdini';
	import ResourceActivityCard from '#lib/domain/activity/ResourceActivityCard.svelte';
	import Confirm from '#lib/ui/Confirm.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { pageModalClick } from '#lib/ui/PageModal.svelte';
	import Time from '#lib/ui/Time.svelte';
	import {
		ActionMenu,
		ActionMenuDivider,
		ActionMenuItem,
		Button,
		Heading,
		Modal,
		Textarea
	} from '#lib/shadcn/ui/index.js';
	import {
		LinkIcon,
		MenuElipsisVerticalIcon,
		PencilIcon,
		ShieldLockIcon,
		TokenIcon,
		TrashIcon
	} from '#lib/icons/index.js';
	import ServiceAccountAuthentications from './ServiceAccountAuthentications.svelte';
	import ServiceAccountRoles from './ServiceAccountRoles.svelte';

	interface Role {
		name: string;
		description: string;
	}

	type ServiceAccountData = {
		id: string;
		name: string;
		description: string;
		createdAt: Date;
		updatedAt: Date;
		lastUsedAt: Date | null;
	} & ServiceAccountRolesFragment &
		ServiceAccountAuthenticationFragment &
		ResourceActivityCardServiceAccountFragment;

	const {
		serviceAccount,
		basePath,
		availableRoles,
		canManage = false,
		access
	}: {
		serviceAccount: ServiceAccountData;
		basePath: string;
		availableRoles: Role[];
		canManage?: boolean;
		access?: Readonly<Record<string, string | null>>;
	} = $props();
	const disabledReason = (permission: string) => access && actionDisabledReason(access, permission);

	const deleteServiceAccount = graphql(`
		mutation DeleteServiceAccount($input: DeleteServiceAccountInput!) {
			deleteServiceAccount(input: $input) {
				serviceAccountDeleted
			}
		}
	`);

	const updateServiceAccount = graphql(`
		mutation UpdateServiceAccount($input: UpdateServiceAccountInput!) {
			updateServiceAccount(input: $input) {
				serviceAccount {
					id
					description
				}
			}
		}
	`);

	let errors: { message: string }[] | undefined = $state.raw();
	let deleteServiceAccountOpen = $state(false);
	let editRolesOpen = $state(false);
	let editingDescription = $state(false);
	let newDescription = $state('');

	function startEditDescription() {
		newDescription = serviceAccount.description;
		editingDescription = true;
	}

	async function saveDescription() {
		errors = undefined;
		const res = await updateServiceAccount.mutate({
			input: { serviceAccountID: serviceAccount.id, description: newDescription }
		});
		if (res.errors) {
			errors = res.errors;
			return;
		}
		editingDescription = false;
	}

	async function handleDeleteServiceAccount() {
		errors = undefined;
		const res = await deleteServiceAccount.mutate({
			input: { serviceAccountID: serviceAccount.id }
		});
		if (res.errors) {
			errors = res.errors;
			return;
		}
		await goto(basePath);
	}
</script>

<GraphErrors {errors} dismissable />

<div class="layout-two-column">
	<div class="detail-page">
		<section aria-labelledby="sa-heading">
			<div class="section-header">
				<Heading size="medium" as="h2" id="sa-heading">{serviceAccount.name}</Heading>
				{#if canManage || access}
					<ActionMenu>
						{#snippet trigger(props)}
							<Button
								variant="secondary"
								size="small"
								icon={MenuElipsisVerticalIcon}
								iconPosition="right"
								{...props}
							>
								Actions
							</Button>
						{/snippet}
						<ActionMenuItem
							icon={PencilIcon}
							disabledReason={disabledReason('service_accounts.update')}
							onselect={startEditDescription}
						>
							Edit description
						</ActionMenuItem>
						<ActionMenuItem
							icon={ShieldLockIcon}
							disabledReason={disabledReason('service_accounts.roles.manage')}
							onselect={() => (editRolesOpen = true)}
						>
							Edit roles
						</ActionMenuItem>
						<ActionMenuItem
							icon={TokenIcon}
							disabledReason={disabledReason('service_accounts.tokens.manage')}
							href="{basePath}/{serviceAccount.id}/token/create"
							onselect={pageModalClick}
						>
							Create API token
						</ActionMenuItem>
						<ActionMenuItem
							icon={LinkIcon}
							disabledReason={disabledReason('service_accounts.workload_bindings.manage')}
							href="{basePath}/{serviceAccount.id}/binding/add"
							onselect={pageModalClick}
						>
							Add workload binding
						</ActionMenuItem>
						<ActionMenuDivider />
						<ActionMenuItem
							icon={TrashIcon}
							disabledReason={disabledReason('service_accounts.delete')}
							variant="danger"
							onselect={() => (deleteServiceAccountOpen = true)}
						>
							Delete service account
						</ActionMenuItem>
					</ActionMenu>
				{/if}
			</div>

			<dl class="settings-list">
				<dt>Description</dt>
				<dd>
					{#if editingDescription}
						<div class="edit-description">
							<Textarea size="small" label="Description" hideLabel bind:value={newDescription} />
							<div class="edit-actions">
								<Button size="xsmall" onclick={saveDescription}>Save</Button>
								<Button
									size="xsmall"
									variant="secondary-neutral"
									onclick={() => (editingDescription = false)}
								>
									Cancel
								</Button>
							</div>
						</div>
					{:else}
						{serviceAccount.description}
					{/if}
				</dd>
				<dt>Created</dt>
				<dd>
					<Time time={serviceAccount.createdAt} distance={true} />
				</dd>
				<dt>Last updated</dt>
				<dd>
					<Time time={serviceAccount.updatedAt} distance={true} />
				</dd>
				<dt>Last used</dt>
				<dd>
					{#if serviceAccount.lastUsedAt}
						<Time time={serviceAccount.lastUsedAt} distance={true} />
					{:else}
						Never
					{/if}
				</dd>
			</dl>
		</section>

		<ServiceAccountRoles serviceAccountRoles={serviceAccount} {availableRoles} />
		<ServiceAccountAuthentications
			{serviceAccount}
			canManage={canManage || !!access}
			tokenDisabledReason={disabledReason('service_accounts.tokens.manage')}
			bindingDisabledReason={disabledReason('service_accounts.workload_bindings.manage')}
		/>
	</div>

	<div class="layout-sidebar">
		<ResourceActivityCard resourceType="serviceAccount" resource={serviceAccount} />
	</div>
</div>

<Confirm
	bind:open={deleteServiceAccountOpen}
	confirmText="Delete"
	variant="danger"
	onconfirm={handleDeleteServiceAccount}
>
	{#snippet header()}
		<Heading size="small" as="h3">Delete service account</Heading>
	{/snippet}
	Are you sure you want to delete the service account <strong>{serviceAccount.name}</strong>? This
	action cannot be undone. All tokens and workload bindings will be removed.
</Confirm>

<Modal bind:open={editRolesOpen} closeButton>
	{#snippet header()}
		<Heading size="small" as="h3">Edit roles</Heading>
	{/snippet}
	<ServiceAccountRoles serviceAccountRoles={serviceAccount} {availableRoles} editable />
	{#snippet footer()}
		<Button size="small" onclick={() => (editRolesOpen = false)}>Done</Button>
	{/snippet}
</Modal>

<style>
	.detail-page {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-32);
	}

	section {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-12);
	}

	.section-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--nais-space-8);
	}

	.edit-description {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-8);
	}

	.edit-actions {
		display: flex;
		gap: var(--nais-space-8);
	}
</style>
