<script lang="ts">
	import { PlusIcon } from '#lib/icons/index.js';
	import {
		Alert,
		Button,
		Detail,
		Heading,
		Modal,
		Select,
		TextField
	} from '#lib/shadcn/ui/index.js';
	import { graphql } from '$houdini';
	import type { AddTeamMemberInput } from '$houdini/graphql/inputs';

	interface Props {
		open: boolean;
		team: string;
		oncreated?: () => void;
	}

	let { open = $bindable(), team, oncreated }: Props = $props();

	const store = graphql(`
		query AddMemberQuery($team: Slug!) {
			users(first: 10000, filter: { sources: TENANT }) {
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

	let role: AddTeamMemberInput['role'] = $state('MEMBER');
	let email: string = $state('');

	let errors: string[] = $state.raw([]);
	const submit = async () => {
		errors = [];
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
			role,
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
		<p>Team members are given access to the team's GCP projects, Grafana, and other services.</p>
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
		<Select label="Role" style="width:150px" bind:value={role}>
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
