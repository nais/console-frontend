<script lang="ts">
	import { graphql, type TeamMembershipType$options } from '$houdini';
	import { membershipTypeLabels } from '#lib/domain/team/membershipType.js';
	import { Alert, Heading, Label, Modal, Select } from '#lib/shadcn/ui/index.js';

	interface Props {
		open: boolean;
		team: string;
		email: string;
		canAssignOwner: boolean;
		onupdated?: () => void;
		onclosed?: () => void;
	}

	let { open = $bindable(), team, email, canAssignOwner, onupdated, onclosed }: Props = $props();

	const store = graphql(`
		query TeamMember($team: Slug!, $email: String!) {
			team(slug: $team) {
				member(email: $email) {
					membershipType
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

	const setMembershipType = graphql(`
		mutation ChangeMembershipType($input: SetTeamMembershipTypeInput!) {
			setTeamMembershipType(input: $input) {
				member {
					membershipType
				}
			}
		}
	`);

	let errors: string[] = $state([]);
	const updateMembershipType = async (e: Event) => {
		if (!e.target) return;
		if (!(e.target instanceof HTMLSelectElement)) return;
		if (
			!canAssignOwner &&
			(e.target.value === 'OWNER' || $store.data?.team.member?.membershipType === 'OWNER')
		) {
			errors = ['Changing team ownership also requires authority over Team administration.'];
			return;
		}

		const result = await setMembershipType.mutate({
			input: {
				teamSlug: team,
				userEmail: email,
				membershipType: e.target.value as TeamMembershipType$options
			}
		});
		if (result.errors?.length) {
			errors = result.errors.map(({ message }) => message);
			return;
		}
		store.fetch({ policy: 'NetworkOnly' });
		onupdated?.();
		open = false;
	};
</script>

<Modal bind:open onclose={() => onclosed?.()}>
	{#snippet header()}
		<Heading>Change membership type</Heading>
	{/snippet}

	{#if $store.data}
		{const member = $derived($store.data.team.member)}

		{#each errors as error (error)}
			<Alert variant="error">{error}</Alert>
		{/each}

		<div class="wrapper">
			<Label>Name</Label>
			<p>{member.user.name}</p>

			<Select
				label="Membership type"
				description="Viewers have read-only access by default. Additional access can be assigned in Access."
				value={member.membershipType}
				onchange={updateMembershipType}
			>
				<option value="OWNER" disabled={!canAssignOwner}>{membershipTypeLabels.OWNER}</option>
				<option value="MEMBER">{membershipTypeLabels.MEMBER}</option>
				<option value="VIEWER">{membershipTypeLabels.VIEWER}</option>
			</Select>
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
