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
	import { grantAudienceDescription, grantAudienceLabel } from './grantAudience';
	import { loadGrantDetails, type GrantDetails } from './grantDetails';
	import {
		grantMatchesFilter,
		hasGrantTermsFilter,
		type GrantSubjectFilters
	} from './grantSubjectFilters';
	import { recipientRolesPath } from './teamGrant';

	type Subject =
		TeamAccessGrantSubjects$result['team']['accessGrantSubjects']['edges'][number]['node'];
	type Grant = Subject['grants']['edges'][number]['node'];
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
		teamSlug?: string;
		canEdit: boolean;
	} = $props();
	const uid = $props.id();
	const recipientKey = $derived(subject.recipient?.id ?? subject.audience);
	const identity = $derived(
		recipientIdentity(subject.recipient, subject.repositoryName, subject.audience)
	);
	let morePages = $state.raw<Subject['grants'][]>([]);
	let additionalDetails = $state.raw<GrantDetails>({});
	let errors = $state<{ message: string }[]>([]);
	let fetching = $state(false);
	const grants = $derived(
		[subject.grants, ...morePages].flatMap((page) => page.edges.map(({ node }) => node))
	);
	const pageInfo = $derived((morePages.at(-1) ?? subject.grants).pageInfo);
	const inherited = $derived(!!teamSlug && subject.scope === 'TENANT');
	const editHref = $derived(
		canEdit && !inherited && recipientKey ? recipientRolesPath(teamSlug, recipientKey) : undefined
	);
	const roles = $derived.by(() => {
		const byRole = new SvelteMap<string, Grant[]>();
		for (const grant of grants) {
			const roleGrants = byRole.get(grant.roleID);
			if (roleGrants) roleGrants.push(grant);
			else byRole.set(grant.roleID, [grant]);
		}
		return Array.from(byRole, ([roleID, roleGrants]) => {
			const role = grantDetails[roleID] ?? additionalDetails[roleID];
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
			return {
				roleID,
				name: role?.__typename === 'AccessRole' ? role.name : 'Role unavailable',
				matches:
					hasGrantTermsFilter(filters) &&
					roleGrants.some((grant) => grantMatchesFilter(grant, filters)),
				restrictions,
				restrictionSummary: `${mixed ? 'Some assignments: ' : ''}${restrictions.map(({ label }) => label).join(', ')}`
			};
		});
	});
	function recipientIdentity(
		recipient: Subject['recipient'],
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
			return {
				icon: PersonGroupIcon,
				label: audienceLabel,
				description: grantAudienceDescription(audience)
			};
		}
		if (repositoryName) return { icon: BranchingIcon, label: `${repositoryName} (repository)` };
		return { icon: ShieldCheckmarkIcon, label: 'Assignment target unavailable' };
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
				node.grants.edges
					.map(({ node }) => node.roleID)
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
				{ ...node.grants, edges: node.grants.edges.filter(({ node }) => !shown.has(node.id)) }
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
				{#each roles as role (role.roleID)}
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
						>
							<span class="role-name">
								{role.name}{#if role.restrictionSummary}
									<span class="role-restrictions">{` (${role.restrictionSummary})`}</span>
								{/if}
								{#if role.matches}<span class="sr-only"> (Matches filters)</span>{/if}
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
		{#if inherited || editHref}
			<div class="subject-action">
				{#if inherited}
					<Tag size="small" variant="info">Inherited from tenant</Tag>
				{:else}
					<Button
						as="a"
						href={editHref}
						variant="secondary"
						size="small"
						icon={PencilIcon}
						ariaLabel={`Edit assignments for ${identity.label}`}
					>
						Edit assignments
					</Button>
				{/if}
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
	.subject-action {
		display: flex;
		align-items: center;
		min-block-size: var(--nais-space-32);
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
