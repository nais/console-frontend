<script lang="ts">
	import { TeamAccessSubjectGrantsStore, type TeamAccessGrantSubjects$result } from '$houdini';
	import {
		BranchingIcon,
		CheckmarkIcon,
		ClockDashedIcon,
		FunnelIcon,
		PencilIcon,
		PersonGroupIcon,
		RobotIcon,
		ShieldCheckmarkIcon,
		UserIcon
	} from '#lib/icons/index.js';
	import { Button, Tag } from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import IconLabel from '#lib/ui/IconLabel.svelte';
	import ListItem from '#lib/ui/ListItem.svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { grantAudienceLabel } from './grantAudience';
	import { loadGrantDetails, type GrantDetails } from './grantDetails';
	import {
		grantMatchesFilter,
		hasGrantTermsFilter,
		type GrantSubjectFilters
	} from './grantSubjectFilters';
	import { recipientRolesPath } from './teamGrant';

	type Subject = TeamAccessGrantSubjects$result['team']['accessGrantSubjects']['nodes'][number];
	type Grant = Subject['grants']['nodes'][number];
	let {
		subject,
		grantDetails,
		filters,
		teamSlug,
		canEdit
	}: {
		subject: Subject;
		grantDetails: GrantDetails;
		filters: GrantSubjectFilters;
		teamSlug: string;
		canEdit: boolean;
	} = $props();
	const uid = $props.id();
	const recipient = $derived(subject.recipientID ? grantDetails[subject.recipientID] : null);
	const recipientKey = $derived(subject.recipientID ?? subject.audience);
	const identity = $derived(recipientIdentity(recipient, subject.repositoryName, subject.audience));
	let morePages = $state.raw<Subject['grants'][]>([]);
	let additionalDetails = $state.raw<GrantDetails>({});
	let errors = $state<{ message: string }[]>([]);
	let fetching = $state(false);
	const grants = $derived([subject.grants, ...morePages].flatMap((page) => page.nodes));
	const pageInfo = $derived((morePages.at(-1) ?? subject.grants).pageInfo);
	const roles = $derived.by(() => {
		const byRole = new SvelteMap<string, Grant[]>();
		for (const grant of grants) {
			const roleGrants = byRole.get(grant.roleID);
			if (roleGrants) roleGrants.push(grant);
			else byRole.set(grant.roleID, [grant]);
		}
		return Array.from(byRole, ([id, roleGrants]) => {
			const role = grantDetails[id] ?? additionalDetails[id];
			const restrictions = [
				{
					label: 'Conditional',
					icon: FunnelIcon,
					count: roleGrants.filter(({ condition }) => condition).length
				},
				{
					label: 'Expires',
					icon: ClockDashedIcon,
					count: roleGrants.filter(({ expiresAt }) => expiresAt).length
				}
			].filter(({ count }) => count > 0);
			const mixed = restrictions.some(({ count }) => count < roleGrants.length);
			const managed = roleGrants.filter((grant) => grant.managed).length;
			return {
				id,
				name: role?.__typename === 'AccessRole' ? role.name : 'Role unavailable',
				matches:
					hasGrantTermsFilter(filters) &&
					roleGrants.some((grant) => grantMatchesFilter(grant, filters)),
				restrictions,
				restrictionSummary: `${mixed ? 'Some grants: ' : ''}${restrictions.map(({ label }) => label).join(', ')}`,
				managed:
					managed === roleGrants.length
						? 'Managed'
						: managed
							? 'Some grants are managed'
							: undefined
			};
		});
	});
	function recipientIdentity(
		recipient: GrantDetails[string] | null,
		repositoryName: string | null,
		audience: Subject['audience']
	) {
		if (recipient?.__typename === 'User') {
			return {
				icon: UserIcon,
				label: recipient.name || recipient.email,
				description:
					recipient.name && recipient.name !== recipient.email ? recipient.email : undefined
			};
		}
		if (recipient?.__typename === 'ServiceAccount') {
			return { icon: RobotIcon, label: `${recipient.name} (service account)` };
		}
		const audienceLabel = grantAudienceLabel(audience);
		if (audienceLabel) {
			const description =
				audience === 'TEAM_OWNERS'
					? 'All owners of this team'
					: audience === 'TEAM_MEMBERS'
						? 'All members of this team'
						: undefined;
			return { icon: PersonGroupIcon, label: audienceLabel, description };
		}
		if (repositoryName) return { icon: BranchingIcon, label: `${repositoryName} (repository)` };
		return { icon: ShieldCheckmarkIcon, label: 'Recipient unavailable' };
	}

	async function loadMore() {
		const after = pageInfo.endCursor;
		if (fetching || !pageInfo.hasNextPage || !after) return;
		fetching = true;
		errors = [];
		const failure = [{ message: 'Could not load more roles. Try again.' }];
		try {
			const { data, errors: queryErrors } = await new TeamAccessSubjectGrantsStore().fetch({
				variables: { id: subject.id, after },
				blocking: true
			});
			const node = data?.node;
			if (
				queryErrors?.length ||
				node?.__typename !== 'AccessGrantSubject' ||
				node.id !== subject.id
			) {
				errors = queryErrors?.length ? queryErrors : failure;
				return;
			}
			const { details, errors: detailErrors } = await loadGrantDetails(
				node.grants.nodes
					.map(({ roleID }) => roleID)
					.filter(
						(id) => !Object.hasOwn(grantDetails, id) && !Object.hasOwn(additionalDetails, id)
					),
				[]
			);
			errors = detailErrors;
			additionalDetails = { ...additionalDetails, ...details };
			const shown = new Set(grants.map(({ id }) => id));
			morePages = [
				...morePages,
				{ ...node.grants, nodes: node.grants.nodes.filter(({ id }) => !shown.has(id)) }
			];
		} catch {
			errors = failure;
		} finally {
			fetching = false;
		}
	}
</script>

<ListItem>
	<div class="subject-row">
		<IconLabel
			label={identity.label}
			description={identity.description}
			icon={identity.icon}
			size="large"
			as="h3"
		/>
		<div class="role-summary">
			<ul
				class="role-list"
				role="list"
				id={`${uid}-roles`}
				aria-label={`Roles for ${identity.label}`}
			>
				{#each roles as role (role.id)}
					{#snippet indicators()}
						<span class="role-indicators" aria-hidden="true">
							{#if role.matches}<CheckmarkIcon size="1em" />{/if}
							{#each role.restrictions as { icon: Icon, label } (label)}
								<Icon size="1em" />
							{/each}
						</span>
					{/snippet}
					<li>
						<Tag
							size="small"
							variant={role.matches ? 'success' : role.restrictions.length ? 'info' : 'neutral'}
							icon={role.matches || role.restrictions.length ? indicators : undefined}
							title={role.managed}
						>
							<span class="role-name">
								{role.name}{#if role.restrictionSummary}
									<span class="role-restrictions">{` (${role.restrictionSummary})`}</span>
								{/if}
								{#if role.matches}<span class="sr-only"> (Matches filters)</span>{/if}
								{#if role.managed}<span class="sr-only"> ({role.managed})</span>{/if}
							</span>
						</Tag>
					</li>
				{/each}
			</ul>
			{#if pageInfo.hasNextPage}
				<Button
					variant="secondary"
					size="small"
					disabled={fetching}
					aria-controls={`${uid}-roles`}
					onclick={loadMore}
				>
					{fetching ? 'Loading roles…' : 'Load more roles'}
					<span class="sr-only"> for {identity.label}</span>
				</Button>
			{/if}
			<GraphErrors {errors} size="small" />
		</div>
		{#if canEdit && recipientKey}
			<div class="subject-action">
				<Button
					as="a"
					href={recipientRolesPath(teamSlug, recipientKey)}
					variant="secondary"
					size="small"
					icon={PencilIcon}
					ariaLabel={`Edit roles for ${identity.label}`}
				>
					Edit roles
				</Button>
			</div>
		{/if}
	</div>
</ListItem>

<style>
	.subject-row {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) auto;
		align-items: start;
		gap: var(--nais-space-8) var(--nais-space-16);
		overflow-wrap: anywhere;
	}
	.role-summary,
	.role-list {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--nais-space-4);
	}
	.role-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.role-name {
		white-space: normal;
	}
	.role-indicators {
		display: inline-flex;
		align-items: center;
		gap: var(--nais-space-2);
	}
	.role-restrictions {
		font-weight: normal;
	}
	@container (max-width: 500px) {
		.subject-row {
			grid-template-columns: minmax(0, 1fr) auto;
		}
		.role-summary {
			grid-column: 1 / -1;
			grid-row: 2;
		}
		.subject-action {
			grid-column: 2;
			grid-row: 1;
		}
	}
</style>
