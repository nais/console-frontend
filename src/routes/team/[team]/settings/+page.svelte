<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { browser } from '$app/env';
	import { resolve } from '$app/paths';
	import {
		ActivityLogActivityType,
		graphql,
		type GetTeamDeleteKey$input,
		type GetTeamDeleteKey$result
	} from '$houdini';
	import { docURL } from '#lib/doc.js';
	import TeamActivityCard from '#lib/domain/activity/TeamActivityCard.svelte';
	import ExternalLink from '#lib/ui/ExternalLink.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import SurfaceCard from '#lib/ui/SurfaceCard.svelte';
	import Time from '#lib/ui/Time.svelte';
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
	import {
		ArrowsCirclepathIcon,
		EyeIcon,
		EyeSlashIcon,
		TokenIcon,
		TrashIcon
	} from '#lib/icons/index.js';
	import type { QueryResult } from 'houdini/runtime';
	import type { PageProps } from './$types';
	import EditText from './EditText.svelte';
	import { actionDisabledReason } from '#lib/domain/access/actionAccess.js';
	import ButtonWithDisabledReason from '#lib/ui/ButtonWithDisabledReason.svelte';

	let { data }: PageProps = $props();
	let { TeamSettings, viewerIsOwner, isAdmin, teamSlug, viewerIsMember } = $derived(data);
	const updateReason = $derived(actionDisabledReason(data.settingsAccess, 'teams.update'));
	const deleteReason = $derived(
		actionDisabledReason(data.settingsAccess, 'teams.delete') ??
			(viewerIsOwner || isAdmin
				? undefined
				: 'Only team owners or global administrators can request team deletion.')
	);
	const deployKeyReadReason = $derived(
		actionDisabledReason(data.settingsAccess, 'deploy_keys.read')
	);
	const deployKeyUpdateReason = $derived(
		actionDisabledReason(data.settingsAccess, 'deploy_keys.update')
	);

	const rotateKey = graphql(`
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

	const updateTeam = graphql(`
		mutation UpdateTeam($input: UpdateTeamInput!) {
			updateTeam(input: $input) {
				team {
					purpose
					slackChannel
				}
			}
		}
	`);

	const updateTeamSlackAlertsChannel = graphql(`
		mutation UpdateTeamSlackAlertsChannel($input: UpdateTeamEnvironmentInput!) {
			updateTeamEnvironment(input: $input) {
				environment {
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

	let showKey = $state(false);
	let showRotateKey = $state(false);
	let showCreateKey = $state(false);
	let showDeleteTeam = $state(false);

	let descriptionErrors: { message: string }[] | undefined = $state.raw();
	let defaultSlackChannelErrors: { message: string }[] | undefined = $state.raw();
	let slackChannelsErrors: { message: string }[] | undefined = $state.raw();

	const formatGARRepo = (repo: string) => {
		const [, projectId, , location, , repository] = repo.split('/');
		return `${location}-docker.pkg.dev/${projectId}/${repository}`;
	};
</script>

<GraphErrors errors={$TeamSettings.errors} />

{#if teamSettings}
	<div class="layout-two-column">
		<div class="main-column">
			<section aria-labelledby="description-heading">
				<Heading as="h2" size="small" id="description-heading">Description</Heading>
				<EditText
					text={teamSettings.purpose}
					onsave={async (text) => {
						descriptionErrors = undefined;
						const data = await updateTeam.mutate({
							input: {
								slug: teamSlug,
								purpose: text
							}
						});

						if (data.errors) {
							descriptionErrors = data.errors;
						}
					}}
					label="Description"
					disabledReason={updateReason}
				/>

				<GraphErrors errors={descriptionErrors} size="small" />
			</section>

			<section aria-labelledby="slack-heading">
				<Heading as="h2" size="small" id="slack-heading">Slack Alert Channels</Heading>
				<dl class="settings-list">
					{#if teamSettings.slackChannel !== ''}
						<dt>Default</dt>
						<dd>
							<EditText
								text={teamSettings.slackChannel}
								variant="textfield"
								onsave={async (text) => {
									defaultSlackChannelErrors = undefined;
									const data = await updateTeam.mutate({
										input: {
											slug: teamSlug,
											slackChannel: text
										}
									});

									if (data.errors) {
										defaultSlackChannelErrors = data.errors;
									}
								}}
								label="Default Slack alert channel"
								disabledReason={updateReason}
							/>
						</dd>
					{/if}
					{#if teamSettings.environments && teamSettings.environments.length > 0}
						{#each teamSettings.environments as env (env.id)}
							<dt>{env.environment.name}</dt>
							<dd>
								<EditText
									text={env.slackAlertsChannel}
									variant="textfield"
									onsave={async (text) => {
										slackChannelsErrors = undefined;
										if (!teamSettings) {
											return;
										}

										const data = await updateTeamSlackAlertsChannel.mutate({
											input: {
												slug: teamSlug,
												environmentName: env.environment.name,
												slackAlertsChannel: text
											}
										});

										if (data.errors) {
											slackChannelsErrors = data.errors;
										}
									}}
									label="{env.environment.name} Slack alert channel"
									disabledReason={updateReason}
								/>
							</dd>
						{/each}
					{/if}
				</dl>
				<GraphErrors errors={defaultSlackChannelErrors} size="small" />
				<GraphErrors errors={slackChannelsErrors} size="small" />
			</section>

			{#if viewerIsMember && !data.legacyDeployDisabled}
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

					{#if teamSettings.deploymentKey}
						{const deployKey = $derived(teamSettings.deploymentKey)}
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
										<ButtonWithDisabledReason
											size="xsmall"
											variant="tertiary"
											onclick={() => {
												showKey = !showKey;
											}}
											icon={EyeIcon}
											aria-label="Show deploy key"
											reason={deployKeyReadReason}
										/>
									{/if}
								</div>
							</dd>
						</dl>
						<div class="buttons">
							{#if deployKeyReadReason}
								<ButtonWithDisabledReason
									size="small"
									variant="tertiary"
									reason={deployKeyReadReason}
								>
									Copy key
								</ButtonWithDisabledReason>
							{:else}
								<CopyButton
									text="Copy key"
									activeText="Key copied"
									variant="action"
									copyText={deployKey.key}
									size="small"
								/>
							{/if}
							<ButtonWithDisabledReason
								size="small"
								variant="danger"
								onclick={() => {
									showRotateKey = !showRotateKey;
								}}
								icon={ArrowsCirclepathIcon}
								reason={deployKeyUpdateReason}
							>
								Rotate key
							</ButtonWithDisabledReason>
						</div>
					{:else}
						<div class="buttons mt-2">
							<ButtonWithDisabledReason
								size="small"
								variant="secondary"
								onclick={() => {
									showCreateKey = !showCreateKey;
								}}
								icon={TokenIcon}
								reason={deployKeyUpdateReason}
							>
								Create key
							</ButtonWithDisabledReason>
						</div>
					{/if}
				</section>
			{/if}

			<section aria-labelledby="danger-zone-heading">
				<Heading as="h2" size="small" id="danger-zone-heading">Danger Zone</Heading>
				<div class="danger-zone">
					<BodyLong spacing>
						Deleting the team will permanently delete all managed resources and all resources within
						them. All applications, databases and jobs owned by the team will be irreversibly
						deleted.
					</BodyLong>
					<BodyLong spacing>
						When you request deletion a delete key will be generated for this team. It is valid for
						1 hour. Another team-owner will have to confirm the deletion by using a generated link
						before the team is irreversibly deleted.
					</BodyLong>

					<ButtonWithDisabledReason
						variant="danger"
						onclick={() => {
							showDeleteTeam = !showDeleteTeam;
							//deleteKeyResp = null;
						}}
						icon={TrashIcon}
						reason={deleteReason}
					>
						Request team deletion
					</ButtonWithDisabledReason>
				</div>
			</section>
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
					viewAllHref="{consoleBase}/team/{teamSlug}/activity-log"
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
	{#if viewerIsMember && !data.legacyDeployDisabled}
		<Modal bind:open={showRotateKey} closeButton={false}>
			{#snippet header()}
				<Heading as="h2" size="medium">Rotate deploy key</Heading>
			{/snippet}
			<BodyShort spacing>Are you sure you want to rotate the deploy key?</BodyShort>

			{#snippet footer()}
				<Button
					variant="danger"
					onclick={async () => {
						//rotateClicked = false;
						showRotateKey = !showRotateKey;
						await rotateKey.mutate({ team: teamSlug });
						//rotateClicked = true;
					}}
				>
					Rotate key
				</Button>
				<Button
					variant="secondary-neutral"
					onclick={() => {
						showRotateKey = !showRotateKey;
					}}
				>
					Cancel
				</Button>
			{/snippet}
		</Modal>

		<Modal bind:open={showCreateKey} closeButton={false}>
			{#snippet header()}
				<Heading as="h2" size="medium">Create deploy key</Heading>
			{/snippet}
			<BodyShort spacing>
				Are you sure you need to create a deploy key? <br />
				If you deploy through GitHub,
				<a href={resolve('/team/[team]/repositories', { team: teamSlug })}>
					add a repository instead
				</a>.
			</BodyShort>

			{#snippet footer()}
				<Button
					variant="primary"
					onclick={async () => {
						showCreateKey = !showCreateKey;
						await rotateKey.mutate({ team: teamSlug });
					}}
				>
					Create key
				</Button>
				<Button
					variant="secondary-neutral"
					onclick={() => {
						showCreateKey = !showCreateKey;
					}}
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
