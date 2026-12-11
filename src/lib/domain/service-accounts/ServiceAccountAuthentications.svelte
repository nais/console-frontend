<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { enhance } from '$app/forms';
	import { fragment, graphql, type ServiceAccountAuthenticationFragment } from '$houdini';
	import { envTagVariant } from '#lib/envTagVariant.js';
	import Confirm from '#lib/ui/Confirm.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import IconLabel from '#lib/ui/IconLabel.svelte';
	import Collection from '#lib/ui/Collection.svelte';
	import ListItem from '#lib/ui/ListItem.svelte';
	import Time from '#lib/ui/Time.svelte';
	import { Detail, Heading } from '#lib/shadcn/ui/index.js';
	import ButtonWithDisabledReason from '#lib/ui/ButtonWithDisabledReason.svelte';
	import { LinkIcon, TokenIcon, TrashIcon } from '#lib/icons/index.js';

	interface Props {
		serviceAccount: ServiceAccountAuthenticationFragment;
		canManage?: boolean;
		tokenDisabledReason?: string;
		bindingDisabledReason?: string;
	}

	let {
		serviceAccount,
		canManage = false,
		tokenDisabledReason,
		bindingDisabledReason
	}: Props = $props();

	const data = $derived(
		fragment(
			serviceAccount,
			graphql(`
				fragment ServiceAccountAuthenticationFragment on ServiceAccount {
					id
					team {
						slug
					}
					workloadBindings(first: 20) {
						pageInfo {
							totalCount
						}
						edges {
							node {
								id
								workload {
									__typename
									name
									teamEnvironment {
										environment {
											name
										}
									}
									team {
										slug
									}
								}
								environment
								teamSlug
								workloadName
								isBroken
								createdAt
								lastUsedAt
							}
						}
					}

					tokens {
						pageInfo {
							totalCount
						}
						edges {
							node {
								id
								description
								name
								createdAt
								lastUsedAt
								expiresAt
							}
						}
					}
				}
			`)
		)
	);

	// Removal state
	let removeErrors: { message: string }[] | undefined = $state.raw();
	let deleteTokenOpen = $state(false);
	let tokenToDelete: { id: string; name: string } | null = $state.raw(null);
	let removeBindingOpen = $state(false);
	let bindingToRemove: { id: string; workloadName: string; environment: string } | null =
		$state.raw(null);

	let deleteTokenForm: HTMLFormElement | undefined = $state();
	let removeBindingForm: HTMLFormElement | undefined = $state();

	function handleDeleteToken() {
		deleteTokenForm?.requestSubmit();
	}

	function handleRemoveBinding() {
		removeBindingForm?.requestSubmit();
	}

	const totalMethods = $derived(
		$data.workloadBindings.pageInfo.totalCount + $data.tokens.pageInfo.totalCount
	);

	type Binding = (typeof $data.workloadBindings.edges)[number]['node'];

	// Tenant-wide accounts have no team, so the workload's team is always shown for those.
	const accountTeam = $derived($data.team?.slug ?? null);

	function bindingHref(binding: Binding) {
		const workload = binding.workload;
		if (!workload) return undefined;
		const kind = workload.__typename === 'Job' ? 'job' : 'app';
		return `${consoleBase}/team/${workload.team.slug}/${workload.teamEnvironment.environment.name}/${kind}/${workload.name}`;
	}

	function bindingDescription(binding: Binding) {
		const team = binding.workload?.team?.slug ?? binding.teamSlug;
		const parts = ['Workload binding'];
		if (!binding.isBroken) {
			parts.push(binding.workload?.__typename === 'Job' ? 'Job' : 'Application');
		}
		if (team !== accountTeam) {
			parts.push(team);
		}
		return parts.join(' · ');
	}
</script>

<section aria-label="Authentication methods">
	<GraphErrors errors={removeErrors} dismissable />

	<Collection title="Authentication methods" count={totalMethods} level="h3" size="small">
		{#each $data.workloadBindings.edges as { node: binding } (binding.id)}
			<ListItem>
				<IconLabel
					size="medium"
					label={binding.workload?.name ?? binding.workloadName}
					icon={LinkIcon}
					tag={[
						{
							label: binding.workload?.teamEnvironment.environment.name ?? binding.environment,
							variant: envTagVariant(
								binding.workload?.teamEnvironment.environment.name ?? binding.environment
							)
						},
						...(binding.isBroken
							? [{ label: 'Missing workload', variant: 'warning' as const }]
							: [])
					]}
					description={bindingDescription(binding)}
					href={bindingHref(binding)}
				/>

				<div class="right">
					<div class="meta">
						{#if binding.lastUsedAt}
							<Detail>
								Last used <Time time={binding.lastUsedAt} distance={true} />
							</Detail>
						{:else}
							<Detail>Never used</Detail>
						{/if}
						<Detail>
							Created <Time time={binding.createdAt} distance={true} />
						</Detail>
					</div>
					{#if canManage}
						<ButtonWithDisabledReason
							size="xsmall"
							variant="tertiary-neutral"
							reason={bindingDisabledReason}
							aria-label="Remove binding for {binding.workload?.name ??
								binding.workloadName}{binding.isBroken ? ' (workload missing)' : ''}"
							onclick={() => {
								bindingToRemove = {
									id: binding.id,
									workloadName: binding.workload?.name ?? binding.workloadName,
									environment:
										binding.workload?.teamEnvironment.environment.name ?? binding.environment
								};
								removeBindingOpen = true;
							}}
						>
							{#snippet icon()}<TrashIcon style="color:var(--destructive)" />{/snippet}
						</ButtonWithDisabledReason>
					{/if}
				</div>
			</ListItem>
		{/each}

		{#each $data.tokens.edges as { node: token } (token.id)}
			<ListItem>
				<IconLabel
					size="medium"
					label={token.name}
					icon={TokenIcon}
					description="API Token · {token.description}"
				/>

				<div class="right">
					<div class="meta">
						{#if token.lastUsedAt}
							<Detail>
								Last used <Time time={token.lastUsedAt} distance={true} />
							</Detail>
						{:else}
							<Detail>Never used</Detail>
						{/if}
						<Detail>
							Created <Time time={token.createdAt} distance={true} />
						</Detail>
						{#if token.expiresAt}
							<Detail>
								Expires <Time time={token.expiresAt} distance={true} />
							</Detail>
						{:else}
							<Detail>Never expires</Detail>
						{/if}
					</div>
					{#if canManage}
						<ButtonWithDisabledReason
							size="xsmall"
							variant="tertiary-neutral"
							reason={tokenDisabledReason}
							aria-label="Delete token {token.name}"
							onclick={() => {
								tokenToDelete = { id: token.id, name: token.name };
								deleteTokenOpen = true;
							}}
						>
							{#snippet icon()}<TrashIcon style="color:var(--destructive)" />{/snippet}
						</ButtonWithDisabledReason>
					{/if}
				</div>
			</ListItem>
		{/each}

		{#if totalMethods === 0}
			<ListItem>No authentication methods configured.</ListItem>
		{/if}
	</Collection>
</section>

<Confirm
	bind:open={deleteTokenOpen}
	confirmText="Delete"
	variant="danger"
	onconfirm={handleDeleteToken}
>
	{#snippet header()}
		<Heading size="small" as="h3">Delete API Token</Heading>
	{/snippet}
	Are you sure you want to delete the token <strong>{tokenToDelete?.name}</strong>? This action
	cannot be undone.
</Confirm>

<Confirm
	bind:open={removeBindingOpen}
	confirmText="Remove"
	variant="danger"
	onconfirm={handleRemoveBinding}
>
	{#snippet header()}
		<Heading size="small" as="h3">Remove Workload Binding</Heading>
	{/snippet}
	Are you sure you want to remove the binding for workload
	<strong>{bindingToRemove?.workloadName}</strong> in environment
	<strong>{bindingToRemove?.environment}</strong>?
</Confirm>

<form
	bind:this={deleteTokenForm}
	method="POST"
	action="?/deleteToken"
	use:enhance={() => {
		removeErrors = undefined;
		return async ({ result, update }) => {
			if (result.type === 'failure') {
				removeErrors = [{ message: (result.data as { error?: string })?.error ?? 'Unknown error' }];
			} else {
				tokenToDelete = null;
			}
			await update();
		};
	}}
	hidden
>
	<input type="hidden" name="tokenId" value={tokenToDelete?.id ?? ''} />
</form>

<form
	bind:this={removeBindingForm}
	method="POST"
	action="?/removeBinding"
	use:enhance={() => {
		removeErrors = undefined;
		return async ({ result, update }) => {
			if (result.type === 'failure') {
				removeErrors = [{ message: (result.data as { error?: string })?.error ?? 'Unknown error' }];
			} else {
				bindingToRemove = null;
			}
			await update();
		};
	}}
	hidden
>
	<input type="hidden" name="bindingId" value={bindingToRemove?.id ?? ''} />
</form>

<style>
	section {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-16);
	}

	.right {
		display: flex;
		align-items: center;
		gap: var(--nais-space-8);
	}

	.meta {
		display: flex;
		flex-direction: column;
		align-items: end;
		gap: var(--nais-space-2);
	}

	@media (max-width: 767px) {
		.meta {
			align-items: flex-end;
		}
	}
</style>
