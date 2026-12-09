<script lang="ts">
	import { graphql } from '$houdini';
	import type { AddTeamMemberInput } from '$houdini/graphql/inputs';
	import { membershipTypeLabels } from '#lib/domain/team/membershipType.js';
	import { Alert, Button, Heading, Modal, Select, TextField } from '#lib/shadcn/ui/index.js';
	import { PlusIcon } from '#lib/icons/index.js';

	interface Props {
		open: boolean;
		team: string;
		canAssignOwner: boolean;
		oncreated?: () => void;
	}

	let { open = $bindable(), team, canAssignOwner, oncreated }: Props = $props();

	const store = graphql(`
		query AddMemberQuery($team: Slug!) {
			users(first: 10000) {
				nodes {
					id
					email
				}
			}
			team(slug: $team) {
				members {
					nodes {
						user {
							email
						}
					}
				}
			}
		}
	`);

	$effect(() => {
		store.fetch({
			variables: {
				team: team
			}
		});
	});

	const create = graphql(`
		mutation CreateMemberMutation($input: AddTeamMemberInput!) {
			addTeamMember(input: $input) {
				member {
					team {
						members {
							nodes {
								user {
									email
								}
							}
						}
					}
					user {
						id
					}
				}
			}
		}
	`);

	let emails = $derived.by(() => {
		const allEmails = $store.data?.users.nodes.map((user) => user.email) ?? [];
		const teamMemberEmails = new Set(
			$store.data?.team.members.nodes.map((member) => member.user.email) ?? []
		);
		return allEmails.filter((email) => !teamMemberEmails.has(email));
	});

	let membershipType: AddTeamMemberInput['membershipType'] = $state('MEMBER');
	let email: string = $state('');

	let errors: string[] = $state.raw([]);
	const submit = async () => {
		errors = [];
		if (membershipType === 'OWNER' && !canAssignOwner) {
			errors = ['Changing team ownership also requires authority over Team administration.'];
			return;
		}
		const userID = $store.data?.users.nodes.find(
			(u) =>
				email.localeCompare(u.email, undefined, {
					sensitivity: 'base'
				}) === 0
		)?.email;
		if (!userID) {
			errors = ['User not found'];
			return;
		}

		const input: AddTeamMemberInput = {
			membershipType,
			teamSlug: team,
			userEmail: userID
		};

		const resp = await create.mutate({
			input
		});

		if (resp.errors) {
			errors = resp.errors.filter((e) => e.message != 'unable to resolve').map((e) => e.message);
			return;
		}

		open = false;
		email = '';

		oncreated?.();
	};
</script>

<Modal bind:open>
	{#snippet header()}
		<Heading>Add Member to {team}</Heading>
	{/snippet}

	{#each errors as error (error)}
		<Alert variant="error" role="alert">{error}</Alert>
	{/each}

	<form
		onsubmit={(e: SubmitEvent) => {
			e.preventDefault();
			submit();
		}}
		class="wrapper"
	>
		<TextField list="add-member-email" type="email" bind:value={email}>
			{#snippet label()}
				Email
			{/snippet}
		</TextField>
		<datalist id="add-member-email">
			{#each emails as email (email)}
				<option value={email}>{email}</option>
			{/each}
		</datalist>
		<br />
		<Select
			label="Membership type"
			description="Viewers have read-only access by default. Additional access can be assigned in Access."
			bind:value={membershipType}
		>
			<option value="OWNER" disabled={!canAssignOwner}>{membershipTypeLabels.OWNER}</option>
			<option value="MEMBER">{membershipTypeLabels.MEMBER}</option>
			<option value="VIEWER">{membershipTypeLabels.VIEWER}</option>
		</Select>
	</form>

	{#snippet footer()}
		<Button type="submit" onclick={submit} icon={PlusIcon}>Add member</Button>
	{/snippet}
</Modal>

<style>
	.wrapper {
		min-width: 400px;
	}

	:global(.tooltipAddMemberWrapper) {
		width: 200px;
	}
</style>
