<script lang="ts">
	import { Button, Detail, Label, Modal, Select } from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { graphql, type TeamMemberRole$options } from '$houdini';
	import { onDestroy } from 'svelte';

	interface Props {
		team: string;
		email: string;
		onupdated: () => void;
		onclosed: () => void;
	}

	let { team, email, onupdated, onclosed }: Props = $props();
	let open = $state(true);
	let destroyed = false;
	onDestroy(() => (destroyed = true));

	const store = graphql(`
		query TeamMember($team: Slug!, $email: String!) {
			team(slug: $team) {
				member(email: $email) {
					role
					user {
						id
						name
					}
				}
			}
		}
	`);

	$effect(() => {
		store.fetch({
			variables: {
				team: team,
				email: email
			}
		});
	});

	const alterRole = graphql(`
		mutation UpdateMemberRoleMutation($input: SetTeamMemberRoleInput!) {
			setTeamMemberRole(input: $input) {
				member {
					role
				}
			}
		}
	`);

	let selectedRole = $state<TeamMemberRole$options>();
	let saving = $state(false);
	let errors = $state<{ message: string }[]>([]);

	async function updateRole(role: TeamMemberRole$options) {
		if (saving || destroyed) return;
		selectedRole = role;
		saving = true;
		errors = [];
		try {
			const result = await alterRole.mutate({ input: { teamSlug: team, userEmail: email, role } });
			if (destroyed) return;
			if (result.errors?.length) {
				errors = result.errors;
				return;
			}
			if (result.data?.setTeamMemberRole?.member?.role !== role) {
				errors = [{ message: 'The API did not confirm the role change.' }];
				return;
			}
		} catch (error) {
			if (!destroyed) {
				console.error('Unable to change member role:', error);
				errors = [{ message: 'Unable to change the member role. Try again.' }];
			}
			return;
		} finally {
			if (!destroyed) saving = false;
		}
		open = false;
		onupdated();
	}

	function changeRole(event: Event & { currentTarget: HTMLSelectElement }) {
		const role = event.currentTarget.value;
		if (role === 'OWNER' || role === 'MEMBER') void updateRole(role);
	}

	let role = $derived(selectedRole ?? $store.data?.team.member.role);
</script>

{#snippet footer()}
	<Button loading={saving} onclick={() => selectedRole && updateRole(selectedRole)}>
		{saving ? 'Saving role' : 'Retry role change'}
	</Button>
{/snippet}

<Modal
	bind:open
	header="Edit Member"
	footer={saving || errors.length ? footer : undefined}
	onBeforeClose={() => !saving}
	onclose={onclosed}
>
	{#if $store.data}
		{const member = $derived($store.data.team.member)}

		<GraphErrors {errors} />

		<div class="wrapper">
			<Label>Name</Label>
			<p>{member.user.name}</p>

			<Select label="Role" style="width:150px" value={role} onchange={changeRole} disabled={saving}>
				<option value="OWNER">Owner</option>
				<option value="MEMBER">Member</option>
			</Select>
			<Detail style="margin-top: var(--nais-space-8); color: var(--muted-foreground)">
				{#if role === 'OWNER'}
					Full access including member administration
				{:else}
					Can modify resources and view secrets
				{/if}
			</Detail>
		</div>
	{/if}
</Modal>

<style>
	p {
		margin: 0 0 var(--nais-space-16) 0;
	}
	.wrapper {
		min-width: 400px;
	}

	:global(.tooltipAddMemberWrapper) {
		width: 200px;
	}
</style>
