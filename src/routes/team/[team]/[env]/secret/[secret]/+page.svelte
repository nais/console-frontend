<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import { ValueEncoding, cache, graphql, type ValueEncoding$options } from '$houdini';
	import { actionDisabledReason } from '#lib/domain/access/actionAccess.js';
	import ButtonWithDisabledReason from '#lib/ui/ButtonWithDisabledReason.svelte';
	import Confirm from '#lib/ui/Confirm.svelte';
	import {
		Alert,
		BodyShort,
		Button,
		CopyButton,
		Heading,
		Loader,
		Modal,
		Table,
		Tbody,
		Td,
		Th,
		Thead,
		ToggleGroup,
		ToggleGroupItem,
		Tr
	} from '#lib/shadcn/ui/index.js';
	import { SvelteMap } from 'svelte/reactivity';

	import ResourceActivityCard from '#lib/domain/activity/ResourceActivityCard.svelte';
	import Labels from '#lib/domain/labels/Labels.svelte';
	import LabelsEditorModal from '#lib/domain/labels/LabelsEditorModal.svelte';
	import type { Label } from '#lib/domain/labels/labels.js';
	import WorkloadLink from '#lib/domain/workload/WorkloadLink.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import ManifestCard from '#lib/ui/ManifestCard.svelte';
	import Textarea from '#lib/ui/Textarea.svelte';
	import {
		DocPencilIcon,
		DownloadIcon,
		EyeSlashIcon,
		PadlockLockedIcon,
		TrashIcon
	} from '#lib/icons/index.js';
	import type { PageProps } from './$types';
	import AddKeyValue from './AddKeyValue.svelte';
	import ViewSecretModal from './ViewSecretModal.svelte';
	import Workloads from './Workloads.svelte';

	let { data }: PageProps = $props();
	let { Secret, teamSlug } = $derived(data);
	let secret = $derived($Secret.data?.team.environment.secret);
	const updateReason = $derived(actionDisabledReason(data.secretAccess, 'secrets.update'));
	const deleteReason = $derived(actionDisabledReason(data.secretAccess, 'secrets.delete'));
	const revealReason = $derived(actionDisabledReason(data.secretAccess, 'secrets.read_values'));

	let secretName = $derived(page.params.secret ?? '');
	let env = $derived(page.params.env ?? '');

	let deleteSecretOpen = $state(false);
	let deleteValueOpen = $state(false);
	let manifestMode: string = $state('env');
	let editValueOpen = $state(false);
	let viewSecretsModalOpen = $state(false);
	let labelsModalOpen = $state(false);

	let keyToDelete = $state('');
	let keyToEdit = $state('');
	let valueToEdit = $state('');

	// Secrets are hidden by default - revealed when user provides justification
	let secretsRevealed = $state(false);

	// Store for revealed secret values (including encoding info)
	interface RevealedValue {
		value: string;
		encoding: ValueEncoding$options;
	}
	let revealedValues = new SvelteMap<string, RevealedValue>();

	// Handle successful secret reveal - receives values directly from the mutation
	const handleRevealSuccess = (
		values: { name: string; value: string; encoding: ValueEncoding$options }[]
	) => {
		secretsRevealed = true;
		revealedValues.clear();
		for (const v of values) {
			revealedValues.set(v.name, { value: v.value, encoding: v.encoding });
		}
	};

	const hideSecrets = () => {
		secretsRevealed = false;
		revealedValues.clear();
	};

	afterNavigate(({ from, to }) => {
		if (!from || from.url.pathname === to?.url.pathname) return;
		hideSecrets();
		viewSecretsModalOpen = false;
		cancelEditValue();
	});

	const revealSecrets = () => {
		if (revealReason) {
			return;
		}
		// Open modal to get justification - values will be returned directly from the mutation
		viewSecretsModalOpen = true;
	};

	const updateSecretLabels = graphql(`
		mutation updateSecretLabels(
			$name: String!
			$team: Slug!
			$env: String!
			$labels: [ResourceLabelInput!]!
		) {
			updateSecret(
				input: { name: $name, teamSlug: $team, environmentName: $env, labels: $labels }
			) {
				secret {
					id
					labels {
						key
						value
					}
				}
			}
		}
	`);

	const saveLabels = async (labels: Label[]) => {
		await updateSecretLabels.mutate({ name: secretName, team: teamSlug, env: env, labels });
		if ($updateSecretLabels.errors) return;
		labelsModalOpen = false;
	};

	const updateSecretValue = graphql(`
		mutation updateSecretValue(
			$name: String!
			$team: Slug!
			$env: String!
			$value: SecretValueInput!
		) {
			updateSecretValue(input: { environment: $env, name: $name, team: $team, value: $value }) {
				secret {
					id
					keys
					lastModifiedBy {
						name
						email
					}
					lastModifiedAt
				}
			}
		}
	`);

	const editValueForKey = async () => {
		if (keyToEdit == '') {
			return;
		}
		await updateSecretValue.mutate({
			name: secretName,
			team: teamSlug,
			env: env,
			value: {
				name: keyToEdit,
				value: valueToEdit
			}
		});

		if ($updateSecretValue.errors) {
			return;
		}

		// Update the local revealed values map with the new value
		if (secretsRevealed) {
			revealedValues.set(keyToEdit, { value: valueToEdit, encoding: ValueEncoding.PLAIN_TEXT });
		}

		editValueOpen = false;
		keyToEdit = '';
	};

	const removeSecretValue = graphql(`
		mutation removeSecretValue($name: String!, $team: Slug!, $env: String!, $valueName: String!) {
			removeSecretValue(
				input: { environment: $env, secretName: $name, team: $team, valueName: $valueName }
			) {
				secret {
					id
					keys
					lastModifiedBy {
						name
						email
					}
					lastModifiedAt
				}
			}
		}
	`);

	const deleteValueFromSecret = async () => {
		if (keyToDelete == '') {
			return;
		}
		await removeSecretValue.mutate({
			name: secretName,
			team: teamSlug,
			env: env,
			valueName: keyToDelete
		});

		if ($removeSecretValue.errors) {
			return;
		}

		// Remove from local revealed values map
		if (secretsRevealed) {
			revealedValues.delete(keyToDelete);
		}

		deleteValueOpen = false;
		keyToDelete = '';
	};

	const deleteMutation = graphql(`
		mutation deleteSecret($name: String!, $team: Slug!, $env: String!) {
			deleteSecret(input: { name: $name, team: $team, environment: $env }) {
				secretDeleted
			}
		}
	`);

	const deleteSecret = async () => {
		const secretId = secret?.id;
		await deleteMutation.mutate({
			name: secretName,
			team: teamSlug,
			env: env
		});

		if ($deleteMutation.errors) {
			return;
		}

		if (secretId) {
			cache.get('Secret', { id: secretId }).delete();
		}

		await goto(consoleBase + '/team/' + teamSlug + '/secrets');
	};

	const openDeleteModal = () => {
		deleteSecretOpen = true;
	};

	const openDeleteValueModal = (key: string) => {
		keyToDelete = key;
		deleteValueOpen = true;
	};

	const openEditValueModal = (key: string, value: string) => {
		if (updateReason || !secretsRevealed || !revealedValues.has(key)) {
			return;
		}
		keyToEdit = key;
		valueToEdit = value;
		editValueOpen = true;
	};

	const cancelEditValue = () => {
		editValueOpen = false;
		keyToEdit = '';
		valueToEdit = '';
	};

	const isBinaryKey = (keyName: string): boolean => {
		const entry = revealedValues.get(keyName);
		return entry?.encoding === ValueEncoding.BASE64;
	};

	const formatBinarySize = (base64Value: string): string => {
		const bytes = Math.floor((base64Value.length * 3) / 4);
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	};

	const downloadBinaryValue = (keyName: string) => {
		const entry = revealedValues.get(keyName);
		if (!entry) return;

		const binaryString = atob(entry.value);
		const bytes = new Uint8Array(binaryString.length);
		for (let i = 0; i < binaryString.length; i++) {
			bytes[i] = binaryString.charCodeAt(i);
		}

		const blob = new Blob([bytes], { type: 'application/octet-stream' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = keyName;
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		URL.revokeObjectURL(url);
	};
</script>

<GraphErrors errors={$Secret.errors} />

{#if $Secret.fetching}
	<div class="loading-centered" role="status" aria-label="Loading">
		<Loader size="3xlarge" />
	</div>
{:else if secret}
	<Confirm
		confirmText="Delete"
		variant="danger"
		bind:open={deleteSecretOpen}
		onconfirm={deleteSecret}
	>
		{#snippet header()}
			<Heading as="h2" size="large">Delete Secret</Heading>
		{/snippet}
		<p>
			This will permanently delete the secret named <b>{secret.name}</b>
			from <b>{env}</b>.
		</p>
		{#if secret.workloads.nodes.length > 0}
			<p>These workloads still reference the secret:</p>
			<ul>
				{#each secret.workloads.nodes as workload (workload.id)}
					<li>
						<WorkloadLink {workload} />
					</li>
				{/each}
			</ul>
			<br />
		{/if}

		Are you sure you want to delete this secret?
	</Confirm>
	<Confirm
		confirmText="Delete key"
		variant="danger"
		bind:open={deleteValueOpen}
		onconfirm={deleteValueFromSecret}
	>
		{#snippet header()}
			<Heading as="h2" size="large">Delete Key From Secret</Heading>
		{/snippet}
		<p>
			This will permanently delete the key <b>{keyToDelete}</b> from the secret named
			<b>{secret.name}</b>
			from <b>{env}</b>.
		</p>
		{#if secret.workloads.nodes.length > 0}
			<p>These workloads reference the secret:</p>
			<ul>
				{#each secret.workloads.nodes as workload (workload.id)}
					<li>
						<WorkloadLink {workload} />
					</li>
				{/each}
			</ul>
			<br />
		{/if}

		Are you sure you want to delete <b>{keyToDelete}</b> from this secret?
	</Confirm>

	{#key secret.id}
		<ViewSecretModal
			bind:open={viewSecretsModalOpen}
			{teamSlug}
			environmentName={env}
			{secretName}
			onSuccess={handleRevealSuccess}
		/>
	{/key}

	<div class="layout-two-column">
		<div class="content">
			<section aria-labelledby="secret-data-heading">
				<div class="section-header">
					<Heading as="h2" id="secret-data-heading" size="medium" spacing>Secret Data</Heading>
					<div class="header-buttons">
						{#if secretsRevealed}
							<Button variant="secondary" size="small" onclick={hideSecrets} icon={EyeSlashIcon}>
								Hide values
							</Button>
						{:else}
							<ButtonWithDisabledReason
								variant="secondary"
								size="small"
								onclick={revealSecrets}
								icon={PadlockLockedIcon}
								reason={revealReason}
							>
								View values
							</ButtonWithDisabledReason>
						{/if}
						<ButtonWithDisabledReason
							variant="danger"
							size="small"
							onclick={openDeleteModal}
							icon={TrashIcon}
							reason={deleteReason}
						>
							Delete
						</ButtonWithDisabledReason>
					</div>
				</div>
				<GraphErrors errors={$deleteMutation.errors} />

				<div class="table-scroll" role="region" aria-label="Secret key-value pairs">
					<Table size="small">
						<Thead>
							<Tr>
								<Th>Key</Th>
								<Th>Value</Th>
								<Th align="right">Actions</Th>
							</Tr>
						</Thead>
						<Tbody>
							{#each secret.keys as keyName (keyName)}
								<Tr>
									<Td>
										<p class="key">
											{keyName}
										</p>
									</Td>
									<Td>
										{#if secretsRevealed && revealedValues.has(keyName)}
											{#if isBinaryKey(keyName)}
												<span class="binary-label">
													Binary data ({formatBinarySize(revealedValues.get(keyName)?.value ?? '')})
												</span>
											{:else}
												<code class="value">
													{revealedValues.get(keyName)?.value}
												</code>
											{/if}
										{:else}
											<code class="value"> •••••••••••••••••••• </code>
										{/if}
									</Td>
									<Td style="width: 120px" align="right">
										<div class="buttons">
											{#if secretsRevealed && revealedValues.has(keyName)}
												{#if isBinaryKey(keyName)}
													<Button
														size="small"
														variant="tertiary"
														title="Download binary value"
														onclick={() => downloadBinaryValue(keyName)}
														icon={DownloadIcon}
													/>
												{:else}
													<CopyButton
														activeText="Value copied"
														variant="action"
														size="small"
														copyText={revealedValues.get(keyName)?.value ?? ''}
													/>
													<ButtonWithDisabledReason
														size="small"
														variant="tertiary"
														aria-label="Edit secret value"
														reason={updateReason}
														onclick={() => {
															openEditValueModal(keyName, revealedValues.get(keyName)?.value ?? '');
														}}
														icon={DocPencilIcon}
													/>
												{/if}
											{/if}
											<ButtonWithDisabledReason
												size="small"
												variant="tertiary-neutral"
												aria-label="Delete key and value"
												reason={updateReason}
												onclick={() => {
													openDeleteValueModal(keyName);
												}}
											>
												{#snippet icon()}
													<TrashIcon style="color:var(--destructive)!important" />
												{/snippet}
											</ButtonWithDisabledReason>
										</div>
									</Td>
								</Tr>
							{/each}
						</Tbody>
					</Table>
				</div>
				<AddKeyValue
					initial={secret.keys.map((k) => ({ name: k }))}
					{teamSlug}
					{env}
					{secretName}
					disabledReason={updateReason}
				/>
			</section>
		</div>

		<div class="layout-sidebar">
			<ManifestCard
				title="Use this secret"
				manifest={manifestMode === 'env'
					? `spec:\n  envFrom:\n    - secret: ${secretName}`
					: `spec:\n  filesFrom:\n    - secret: ${secretName}\n      mountPath: /var/run/secrets/${secretName}`}
			>
				<ToggleGroup size="small" value={manifestMode} onchange={(val) => (manifestMode = val)}>
					<ToggleGroupItem value="env">Environment</ToggleGroupItem>
					<ToggleGroupItem value="files">Files</ToggleGroupItem>
				</ToggleGroup>
			</ManifestCard>
			<Workloads workloads={secret.workloads} />
			<Labels labels={secret.labels ?? []} onEdit={() => (labelsModalOpen = true)} />
			<ResourceActivityCard resourceType="secret" resource={secret} />
		</div>
	</div>

	<Modal bind:open={editValueOpen} onclose={cancelEditValue} width="medium">
		{#snippet header()}
			<Heading as="h2" size="large">Editing Value of Key <i>{keyToEdit}</i></Heading>
		{/snippet}
		{#if ($Secret.data?.team.environment.secret.workloads.nodes ?? []).length > 0}
			<Alert variant="info" size="small">
				<BodyShort>
					Editing this secret will cause a restart of the applications listed below.
				</BodyShort>
				<ul>
					{#each $Secret.data?.team.environment.secret.workloads.nodes ?? [] as workload (workload.id)}
						<li><WorkloadLink {workload} /></li>
					{/each}
				</ul>
			</Alert>
		{/if}
		<div class="entry">
			<Textarea bind:text={valueToEdit} label="Value" description="Example: some-value" />
		</div>
		{#snippet footer()}
			<Button variant="primary" size="small" onclick={editValueForKey}>Save</Button>
			<Button variant="secondary" size="small" onclick={cancelEditValue}>Cancel</Button>
		{/snippet}
	</Modal>

	{#if labelsModalOpen}
		<LabelsEditorModal
			labels={secret.labels}
			title="Edit secret labels"
			access={{ targetID: secret.id, permission: 'secrets.update', scope: 'for these labels' }}
			errors={$updateSecretLabels.errors}
			onsave={saveLabels}
			onclose={() => (labelsModalOpen = false)}
		/>
	{/if}
{/if}

<style>
	.content {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-16);
		min-width: 0;
	}

	.section-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--nais-space-8);
	}

	.header-buttons {
		display: flex;
		gap: var(--nais-space-8);
	}

	.buttons {
		justify-content: flex-end;
		display: flex;
	}

	.entry {
		margin: var(--nais-space-32) 0;
	}

	.value {
		font-family: monospace;
		font-size: var(--sh-font-size-sm);
		word-break: break-all;
	}

	.binary-label {
		font-size: var(--sh-font-size-sm);
		color: var(--muted-foreground);
		font-style: italic;
	}

	ul {
		list-style: none;
		margin: 0;
		padding: 0 0 0 var(--nais-space-16);
	}

	@media (max-width: 767px) {
		.section-header {
			flex-direction: column;
			align-items: flex-start;
		}
	}
</style>
