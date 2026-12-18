<script lang="ts">
	import { fragment, graphql, type ServiceAccountRolesFragment } from '$houdini';
	import {
		BodyLong,
		Checkbox,
		CheckboxGroup,
		ErrorMessage,
		Heading
	} from '#lib/shadcn/ui/index.js';

	interface Role {
		name: string;
		description: string;
	}

	interface Props {
		availableRoles: Role[];
		serviceAccountRoles: ServiceAccountRolesFragment;
		editable?: boolean;
	}

	let { availableRoles, serviceAccountRoles, editable = false }: Props = $props();

	const uid = $props.id();

	const actualRoles = $derived(
		fragment(
			serviceAccountRoles,
			graphql(`
				fragment ServiceAccountRolesFragment on ServiceAccount {
					id
					roles(first: 20) {
						edges {
							node {
								name
								description
							}
						}
					}
				}
			`)
		)
	);

	const assignRole = graphql(`
		mutation AssignRoleToServiceAccount($input: AssignRoleToServiceAccountInput!) {
			assignRoleToServiceAccount(input: $input) {
				serviceAccount {
					id
					...ServiceAccountRolesFragment
				}
			}
		}
	`);

	const revokeRole = graphql(`
		mutation RevokeRoleFromServiceAccount($input: RevokeRoleFromServiceAccountInput!) {
			revokeRoleFromServiceAccount(input: $input) {
				serviceAccount {
					id
					...ServiceAccountRolesFragment
				}
			}
		}
	`);

	const unconfirmed =
		'Unable to confirm the role change. The change may have been saved. Refresh the page before trying again.';
	let mutationError = $state<string>();
	let pendingRoles = $state.raw<string[]>();

	const list = $derived.by(() => {
		if (!$actualRoles?.roles) {
			return [];
		}

		const actualRoleNames = new Set($actualRoles.roles.edges.map(({ node }) => node.name));

		return availableRoles
			.map((role) => ({
				name: role.name,
				description: role.description,
				hasRole: actualRoleNames.has(role.name)
			}))
			.sort((a, b) => a.name.localeCompare(b.name));
	});

	const selectedRoles = $derived(list.filter((role) => role.hasRole).map((role) => role.name));

	async function handleOnChange(e: Event) {
		const target = e.target;
		if (!(target instanceof HTMLInputElement)) return;
		const roleName = target.value;
		const assign = target.checked;
		const hadRole = (pendingRoles ?? selectedRoles).includes(roleName);
		target.checked = hadRole;
		if (!editable || pendingRoles || assign === hadRole) return;

		const serviceAccountID = $actualRoles?.id;
		if (!serviceAccountID) {
			mutationError = unconfirmed;
			return;
		}

		mutationError = undefined;
		pendingRoles = selectedRoles;
		try {
			const mutation = assign ? assignRole : revokeRole;
			const { data, errors } = await mutation.mutate({ input: { serviceAccountID, roleName } });
			if (errors?.length) {
				const rejected =
					!data &&
					errors.every(
						({ extensions }) =>
							extensions?.code === 'GRAPHQL_PARSE_FAILED' ||
							extensions?.code === 'GRAPHQL_VALIDATION_FAILED'
					);
				mutationError = rejected ? errors[0].message : unconfirmed;
				return;
			}

			const account =
				data &&
				('assignRoleToServiceAccount' in data
					? data.assignRoleToServiceAccount?.serviceAccount
					: data.revokeRoleFromServiceAccount?.serviceAccount);
			if (account?.id !== serviceAccountID) mutationError = unconfirmed;
		} catch (error) {
			console.error('Unable to confirm service account role change:', error);
			mutationError = unconfirmed;
		} finally {
			pendingRoles = undefined;
		}
	}
</script>

<section aria-labelledby="roles-heading-{uid}">
	<Heading size="small" as="h3" id="roles-heading-{uid}">Assigned Roles</Heading>
	{#if editable}
		<BodyLong>
			Service accounts have read access to everything a user has access to, except secrets. You can
			grant additional roles below.
		</BodyLong>
		{#if mutationError}
			<ErrorMessage>{mutationError}</ErrorMessage>
		{/if}
		<CheckboxGroup
			value={[...(pendingRoles ?? selectedRoles)]}
			legend="Assigned roles"
			hideLegend
			disabled={pendingRoles !== undefined}
			onchange={handleOnChange}
		>
			{#each list as role (role.name)}
				<Checkbox value={role.name} description={role.description}>
					{role.name}
				</Checkbox>
			{:else}
				<p>No available roles found.</p>
			{/each}
		</CheckboxGroup>
	{:else}
		{const assignedRoles = $derived(list.filter((r) => r.hasRole))}
		{#if assignedRoles.length > 0}
			<dl class="role-list">
				{#each assignedRoles as role (role.name)}
					<div class="role-item">
						<dt>{role.name}</dt>
						<dd>{role.description}</dd>
					</div>
				{/each}
			</dl>
		{:else}
			<p>No roles assigned.</p>
		{/if}
	{/if}
</section>

<style>
	section {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-12);
	}

	.role-list {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-8);
	}

	.role-item dt {
		font-weight: var(--sh-font-weight-semibold);
	}

	.role-item dd {
		margin: 0;
		color: var(--foreground);
		font-size: var(--sh-font-size-sm);
	}
</style>
