<script lang="ts">
	import { docURL } from '#lib/doc.js';
	import TeamActivityCard from '#lib/domain/activity/TeamActivityCard.svelte';
	import {
		ArrowsCirclepathIcon,
		EyeIcon,
		EyeSlashIcon,
		TokenIcon,
		TrashIcon
	} from '#lib/icons/index.js';
	import {
		Alert,
		BodyLong,
		BodyShort,
		Button,
		CopyButton,
		Detail,
		Heading,
		Modal,
		TextField
	} from '#lib/shadcn/ui/index.js';
	import ExternalLink from '#lib/ui/ExternalLink.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import SurfaceCard from '#lib/ui/SurfaceCard.svelte';
	import Time from '#lib/ui/Time.svelte';
	import { browser } from '$app/env';
	import { resolve } from '$app/paths';
	import {
		ActivityLogActivityType,
		graphql,
		type GetTeamDeleteKey$input,
		type GetTeamDeleteKey$result
	} from '$houdini';
	import type { GraphQLError, QueryResult } from 'houdini/runtime';
	import { DataSource } from 'houdini/runtime/types';
	import { onDestroy } from 'svelte';
	import type { PageData } from './$types';
	import EditText, { type SaveTextResult } from './EditText.svelte';

	let { data }: { data: PageData } = $props();
	let { TeamSettings, viewerIsOwner, teamSlug, viewerIsMember } = $derived(data);

	const deployKeyMutation = graphql(`
		mutation RotateDeployKey($team: Slug!) {
			changeDeploymentKey(input: { teamSlug: $team }) {
				deploymentKey {
					created
					expires
					key
				}
			}
		}
	`);

	const currentDeployKey = graphql(`
		query CurrentDeployKey($team: Slug!) {
			team(slug: $team) {
				slug
				deploymentKey {
					created
					expires
					key
				}
			}
		}
	`);

	const updateDescription = graphql(`
		mutation UpdateTeamDescription($input: UpdateTeamInput!) {
			updateTeam(input: $input) {
				team {
					purpose
				}
			}
		}
	`);

	const updateDefaultSlackChannel = graphql(`
		mutation UpdateTeamDefaultSlackChannel($input: UpdateTeamInput!) {
			updateTeam(input: $input) {
				team {
					slackChannel
				}
			}
		}
	`);

	const updateTeamSlackAlertsChannel = graphql(`
		mutation UpdateTeamSlackAlertsChannel($input: UpdateTeamEnvironmentInput!) {
			updateTeamEnvironment(input: $input) {
				teamEnvironment {
					slackAlertsChannel
				}
			}
		}
	`);

	const getTeamDeleteKey = graphql(`
		mutation GetTeamDeleteKey($input: RequestTeamDeletionInput!) {
			requestTeamDeletion(input: $input) {
				key {
					createdAt
					createdBy {
						email
					}
					expires
					key
					team {
						slug
					}
				}
			}
		}
	`);

	let deleteKeyLoading = $state(false);
	let deleteKeyResp: QueryResult<GetTeamDeleteKey$result, GetTeamDeleteKey$input> | null =
		$state.raw(null);

	let teamSettings = $derived($TeamSettings.data?.team);
	let canManageKey = $derived(viewerIsMember && !data.legacyDeployDisabled);
	let deployKey = $derived(teamSettings?.deploymentKey);
	let nextKeyAction = $derived<'create' | 'rotate'>(deployKey ? 'rotate' : 'create');
	let keyLoadFailed = $derived(
		deployKey === undefined ||
			$TeamSettings.errors?.some((error) => error.path?.includes('deploymentKey'))
	);
	let settingsErrors = $derived(
		$TeamSettings.errors?.map((error) =>
			error.path?.includes('deploymentKey') ? { message: 'Could not load the deploy key.' } : error
		)
	);

	let showKey = $state(false);
	let showKeyDialog = $state(false);
	let keyAction = $state<'create' | 'rotate'>('create');
	let keyPending = $state(false);
	type KeyWriteOutcome = 'confirmed' | 'unconfirmed';
	let keyOutcome = $state<KeyWriteOutcome | 'checked' | null>(null);
	let keyNeedsRefresh = $derived(keyOutcome === 'confirmed' || keyOutcome === 'unconfirmed');
	let showDeleteTeam = $state(false);
	let editingDefaultSlackChannel = $state(false);

	let destroyed = false;
	onDestroy(() => (destroyed = true));

	function openKeyDialog() {
		if (!keyNeedsRefresh) {
			keyAction = nextKeyAction;
			keyOutcome = null;
		}
		showKeyDialog = true;
	}

	async function writeDeployKey(): Promise<KeyWriteOutcome> {
		try {
			const result = await deployKeyMutation.mutate({ team: teamSlug });
			if (!result.errors?.length && result.data?.changeDeploymentKey?.deploymentKey?.key) {
				return 'confirmed';
			}
		} catch {
			return 'unconfirmed';
		}
		return 'unconfirmed';
	}

	async function submitKeyDialog() {
		if (keyPending || !canManageKey) return;
		if (!keyNeedsRefresh && (keyLoadFailed || keyAction !== nextKeyAction)) return;

		keyPending = true;
		try {
			if (!keyNeedsRefresh) {
				showKey = false;
				keyOutcome = await writeDeployKey();
				if (keyOutcome === 'confirmed' && keyAction === 'rotate') {
					keyOutcome = null;
					showKeyDialog = false;
					return;
				}
			}

			if (destroyed || !canManageKey) return;
			showKey = false;
			const unsubscribe = currentDeployKey.subscribe(() => {});
			const result = await currentDeployKey
				.fetch({ variables: { team: teamSlug }, policy: 'NetworkOnly' })
				.finally(unsubscribe)
				.catch(() => null);
			const team = result?.data?.team;
			if (
				result?.source === DataSource.Network &&
				!result.errors?.length &&
				team?.slug === teamSlug &&
				(team.deploymentKey?.key || (team.deploymentKey === null && keyOutcome === 'unconfirmed'))
			) {
				keyOutcome = keyOutcome === 'unconfirmed' ? 'checked' : null;
				showKeyDialog = false;
			}
		} finally {
			keyPending = false;
		}
	}

	function textSaveResult(
		field: 'purpose' | 'slackChannel' | 'slackAlertsChannel',
		errors: GraphQLError[] | null,
		confirmed: boolean
	): SaveTextResult {
		if (!errors?.length && confirmed) return { ok: true };
		const messages = [
			...new Set(
				errors
					?.filter(
						({ extensions }) => extensions && 'field' in extensions && extensions.field === field
					)
					.map(({ message }) => message)
			)
		];
		return messages.length ? { ok: false, messages } : { ok: false };
	}

	const formatGARRepo = (repo: string) => {
		const [, projectId, , location, , repository] = repo.split('/');
		return `${location}-docker.pkg.dev/${projectId}/${repository}`;
	};
</script>

<GraphErrors errors={settingsErrors} />

{#if teamSettings}
	<div class="layout-two-column">
		<div class="main-column">
			<section aria-labelledby="description-heading">
				<Heading as="h2" size="small" id="description-heading">Description</Heading>
				<EditText
					label="description"
					text={teamSettings.purpose}
					onsave={async (text) => {
						const result = await updateDescription.mutate({
							input: {
								slug: teamSlug,
								purpose: text
							}
						});

						return textSaveResult(
							'purpose',
							result.errors,
							typeof result.data?.updateTeam?.team?.purpose === 'string'
						);
					}}
					isMember={viewerIsMember}
				/>
			</section>

			<section aria-labelledby="slack-heading">
				<Heading as="h2" size="small" id="slack-heading">Slack Alert Channels</Heading>
				<dl class="settings-list">
					{#if teamSettings.slackChannel !== '' || editingDefaultSlackChannel}
						<dt>Default</dt>
						<dd>
							<EditText
								label="default Slack channel"
								text={teamSettings.slackChannel}
								variant="textfield"
								bind:editing={editingDefaultSlackChannel}
								onsave={async (text) => {
									const result = await updateDefaultSlackChannel.mutate({
										input: {
											slug: teamSlug,
											slackChannel: text
										}
									});

									return textSaveResult(
										'slackChannel',
										result.errors,
										typeof result.data?.updateTeam?.team?.slackChannel === 'string'
									);
								}}
								isMember={viewerIsMember}
							/>
						</dd>
					{/if}
					{#if teamSettings.environments && teamSettings.environments.length > 0}
						{#each teamSettings.environments as env (env.id)}
							<dt>{env.environment.name}</dt>
							<dd>
								<EditText
									label="{env.environment.name} Slack alert channel"
									text={env.slackAlertsChannel}
									variant="textfield"
									onsave={async (text) => {
										const result = await updateTeamSlackAlertsChannel.mutate({
											input: {
												slug: teamSlug,
												environmentName: env.environment.name,
												slackAlertsChannel: text
											}
										});

										return textSaveResult(
											'slackAlertsChannel',
											result.errors,
											typeof result.data?.updateTeamEnvironment?.teamEnvironment
												?.slackAlertsChannel === 'string'
										);
									}}
									isMember={viewerIsMember}
								/>
							</dd>
						{/each}
					{/if}
				</dl>
			</section>

			{#if canManageKey}
				<section aria-labelledby="deploy-key-heading">
					<Heading as="h2" size="small" id="deploy-key-heading">Deploy Key</Heading>
					<BodyShort>
						Deploy keys can be used to authenticate for deployments instead of using
						<a
							href={docURL(
								'/build/how-to/build-and-deploy/#authorize-your-github-repository-for-deployment'
							)}
						>
							repository authorization
						</a>. This allows for deploying from other CI systems than GitHub Actions, as well as
						from local machines.
					</BodyShort>

					{#if keyOutcome === 'checked'}
						<Alert variant="info" size="small">
							The current deploy key was refreshed. Review it before making another change.
						</Alert>
					{/if}
					{#if keyNeedsRefresh}
						<div class="buttons mt-2">
							<Button size="small" variant="secondary" onclick={openKeyDialog}>
								Check current key
							</Button>
						</div>
					{:else if keyLoadFailed}
						<BodyShort>Reload the page to check the current key before making changes.</BodyShort>
					{:else if deployKey}
						<dl>
							<dt>Created:</dt>
							<dd><Time time={deployKey.created} distance={true} /></dd>
							<dt>Expires:</dt>
							<dd><Time time={deployKey.expires} distance={true} /></dd>
							<dt>Key:</dt>
							<dd>
								<div class="deployKey">
									{#if showKey}
										{deployKey.key}
										<Button
											size="xsmall"
											variant="tertiary"
											onclick={() => {
												showKey = !showKey;
											}}
											icon={EyeSlashIcon}
											aria-label="Hide deploy key"
										/>
									{:else}
										{deployKey.key.replaceAll(/./g, '*')}
										<Button
											size="xsmall"
											variant="tertiary"
											onclick={() => {
												showKey = !showKey;
											}}
											icon={EyeIcon}
											aria-label="Show deploy key"
										/>
									{/if}
								</div>
							</dd>
						</dl>
						<div class="buttons">
							<CopyButton
								text="Copy key"
								activeText="Key copied"
								variant="action"
								copyText={deployKey.key}
								size="small"
							/>
							<Button
								size="small"
								variant="danger"
								onclick={openKeyDialog}
								icon={ArrowsCirclepathIcon}
							>
								Rotate key
							</Button>
						</div>
					{:else}
						<div class="buttons mt-2">
							<Button size="small" variant="secondary" onclick={openKeyDialog} icon={TokenIcon}>
								Create key
							</Button>
						</div>
					{/if}
				</section>
			{/if}

			{#if viewerIsOwner}
				<section aria-labelledby="danger-zone-heading">
					<Heading as="h2" size="small" id="danger-zone-heading">Danger Zone</Heading>
					<div class="danger-zone">
						<BodyLong spacing>
							Deleting the team will permanently delete all managed resources and all resources
							within them. All applications, databases and jobs owned by the team will be
							irreversibly deleted.
						</BodyLong>
						<BodyLong spacing>
							When you request deletion a delete key will be generated for this team. It is valid
							for 1 hour. Another team-owner will have to confirm the deletion by using a generated
							link before the team is irreversibly deleted.
						</BodyLong>

						<Button
							variant="danger"
							onclick={() => {
								showDeleteTeam = !showDeleteTeam;
								//deleteKeyResp = null;
							}}
							icon={TrashIcon}
						>
							Request team deletion
						</Button>
					</div>
				</section>
			{/if}
		</div>
		<div class="layout-sidebar">
			<SurfaceCard title="Managed Resources">
				<dl>
					{#if $TeamSettings.data?.team.externalResources}
						{const external = $derived($TeamSettings.data.team.externalResources)}
						{#if external.googleArtifactRegistry}
							<Detail as="dt">Google Artifact Registry</Detail>
							<BodyShort as="dd">
								<ExternalLink
									href="https://{formatGARRepo(external.googleArtifactRegistry.repository)}"
								>
									{formatGARRepo(external.googleArtifactRegistry.repository)}
								</ExternalLink>
							</BodyShort>
						{/if}
						{#if external.entraIDGroup}
							<Detail as="dt">Entra ID Group</Detail>
							<BodyShort as="dd">
								<ExternalLink
									href="https://myaccount.microsoft.com/groups/{external.entraIDGroup.groupID}"
								>
									{external.entraIDGroup.groupID}
								</ExternalLink>
							</BodyShort>
						{/if}
						{#if external.cdn}
							<Detail as="dt">Team CDN bucket</Detail>
							<BodyShort as="dd">
								<ExternalLink
									href="https://console.cloud.google.com/storage/browser/{external.cdn.bucket}"
								>
									{external.cdn.bucket}
								</ExternalLink>
							</BodyShort>
						{/if}
					{/if}
					{#each $TeamSettings.data?.team.environments.filter((e) => e.gcpProjectID) ?? [] as teamEnvironment (teamEnvironment.id)}
						<Detail as="dt">Team project in {teamEnvironment.environment.name}</Detail>
						<BodyShort as="dd">
							<ExternalLink
								href="https://console.cloud.google.com/home/dashboard?project={teamEnvironment.gcpProjectID}"
							>
								{teamEnvironment.gcpProjectID}
							</ExternalLink>
						</BodyShort>
					{/each}
				</dl>
			</SurfaceCard>
			<SurfaceCard title="Sync Status">
				<p>
					{#if teamSettings.lastSuccessfulSync}
						Synced <Time time={teamSettings.lastSuccessfulSync} distance={true} />
					{:else}
						No successful syncs
					{/if}
				</p>
			</SurfaceCard>
			{#if $TeamSettings.data?.team}
				<TeamActivityCard
					{teamSlug}
					viewAllHref="/team/{teamSlug}/activity-log"
					filter={{
						activityTypes: [
							ActivityLogActivityType.TEAM_CONFIRM_DELETE_KEY,
							ActivityLogActivityType.TEAM_CREATE_DELETE_KEY,
							ActivityLogActivityType.TEAM_CREATED,
							ActivityLogActivityType.TEAM_DEPLOY_KEY_UPDATED,
							ActivityLogActivityType.TEAM_ENVIRONMENT_UPDATED,
							ActivityLogActivityType.TEAM_MEMBER_ADDED,
							ActivityLogActivityType.TEAM_MEMBER_REMOVED,
							ActivityLogActivityType.TEAM_MEMBER_SET_ROLE,
							ActivityLogActivityType.TEAM_UPDATED
						]
					}}
				/>
			{/if}
		</div>
	</div>
{/if}
{#if browser}
	{#if canManageKey}
		<Modal
			bind:open={showKeyDialog}
			header={keyNeedsRefresh
				? 'Check current deploy key'
				: keyAction === 'create'
					? 'Create deploy key'
					: 'Rotate deploy key'}
			closeButton={false}
			onBeforeClose={() => !keyPending}
		>
			{#if keyNeedsRefresh}
				{#if keyPending}
					<BodyShort>Checking the current deploy key…</BodyShort>
				{:else}
					<Alert variant="error" size="small">
						{keyOutcome === 'confirmed'
							? 'The deploy key was created, but settings could not be refreshed.'
							: 'The deploy key may have changed, but the current key could not be checked.'}
						Check the current key before making another change.
					</Alert>
				{/if}
			{:else if keyAction === 'create'}
				<BodyShort spacing>
					Are you sure you need to create a deploy key? <br />
					If you deploy through GitHub,
					<a href={resolve('/(console)/team/[team]/repositories', { team: teamSlug })}>
						add a repository instead
					</a>.
				</BodyShort>
			{:else}
				<BodyShort spacing>Are you sure you want to rotate the deploy key?</BodyShort>
			{/if}
			{#snippet footer()}
				<Button
					variant={keyNeedsRefresh || keyAction === 'create' ? 'primary' : 'danger'}
					loading={keyPending}
					disabled={!keyNeedsRefresh && (keyLoadFailed || keyAction !== nextKeyAction)}
					onclick={submitKeyDialog}
				>
					{keyNeedsRefresh
						? 'Check current key'
						: keyAction === 'create'
							? 'Create key'
							: 'Rotate key'}
				</Button>
				<Button
					variant="secondary-neutral"
					disabled={keyPending}
					onclick={() => (showKeyDialog = false)}
				>
					Cancel
				</Button>
			{/snippet}
		</Modal>
	{/if}

	<Modal bind:open={showDeleteTeam}>
		{#snippet header()}
			<Heading as="h2" size="medium">Request Team Deletion</Heading>
		{/snippet}

		{#if !deleteKeyResp?.data}
			<BodyLong>
				Confirm that you intend to delete <strong>{teamSlug}</strong> and all resources related to it.
			</BodyLong>
		{/if}

		{#if deleteKeyResp?.errors}
			<GraphErrors errors={deleteKeyResp.errors}></GraphErrors>
		{:else if deleteKeyResp?.data}
			{const key = $derived(
				window.location + '/confirm_delete?key=' + deleteKeyResp.data.requestTeamDeletion.key?.key
			)}
			<Alert variant="info">
				Deletion of <strong>{teamSlug}</strong> has been requested. To finalize the deletion send
				this link to another team owner and let them confirm the deletion.

				<div class="deletewrapper">
					<div>
						<TextField
							label="Sharable url"
							hideLabel={true}
							readonly={true}
							size="small"
							value={key}
						></TextField>
					</div>
					<CopyButton
						text="Copy URL"
						activeText="URL copied"
						variant="action"
						copyText={key}
						size="small"
					/>
				</div>
			</Alert>
		{/if}

		{#snippet footer()}
			{#if !deleteKeyResp?.data}
				<Button
					type="submit"
					loading={deleteKeyLoading}
					onclick={async () => {
						deleteKeyLoading = true;
						deleteKeyResp = await getTeamDeleteKey.mutate({
							input: { slug: teamSlug }
						});
						deleteKeyLoading = false;
					}}
				>
					Confirm
				</Button>
				<Button
					variant="tertiary"
					disabled={deleteKeyLoading}
					type="reset"
					onclick={() => {
						showDeleteTeam = !showDeleteTeam;
					}}
				>
					Cancel
				</Button>
			{:else}
				<Button
					onclick={() => {
						showDeleteTeam = !showDeleteTeam;
					}}
				>
					Close
				</Button>
			{/if}
		{/snippet}
	</Modal>
{/if}

<style>
	.main-column {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-32);
	}

	.settings-list dd {
		display: flex;
		align-items: center;
		gap: var(--nais-space-4);
	}

	.danger-zone {
		padding: var(--nais-space-16);
		border-radius: var(--nais-radius-8);
		border: 1px solid var(--destructive-border);
	}

	.deployKey {
		font-family: monospace;
		padding-bottom: var(--nais-space-16);
		word-break: break-all;
		overflow-wrap: break-word;
	}

	.buttons {
		display: flex;
		flex-direction: row;
		gap: var(--nais-space-16);
	}

	.deletewrapper {
		display: flex;
		gap: var(--nais-space-4);
	}

	.deletewrapper div {
		flex-grow: 1;
	}

	@media (max-width: 767px) {
		.buttons {
			flex-wrap: wrap;
		}

		.deletewrapper {
			flex-direction: column;
			gap: var(--nais-space-8);
		}
	}
</style>
