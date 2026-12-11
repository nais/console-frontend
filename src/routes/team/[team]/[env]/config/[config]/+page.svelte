<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { ValueEncoding, graphql } from '$houdini';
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

	import ResourceActivityCard from '#lib/domain/activity/ResourceActivityCard.svelte';
	import Labels from '#lib/domain/labels/Labels.svelte';
	import LabelsEditorModal from '#lib/domain/labels/LabelsEditorModal.svelte';
	import type { Label } from '#lib/domain/labels/labels.js';
	import WorkloadLink from '#lib/domain/workload/WorkloadLink.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import ManifestCard from '#lib/ui/ManifestCard.svelte';
	import Textarea from '#lib/ui/Textarea.svelte';
	import { DocPencilIcon, DownloadIcon, TrashIcon } from '#lib/icons/index.js';
	import type { PageProps } from './$types';
	import AddKeyValue from './AddKeyValue.svelte';
	import Workloads from './Workloads.svelte';

	let { data }: PageProps = $props();
	let { Config, teamSlug } = $derived(data);
	let config = $derived($Config.data?.team.environment.config);
	const updateReason = $derived(actionDisabledReason(data.configAccess, 'configs.update'));
	const deleteReason = $derived(actionDisabledReason(data.configAccess, 'configs.delete'));

	let configName = $derived(page.params.config ?? '');
	let env = $derived(page.params.env ?? '');

	let deleteConfigOpen = $state(false);
	let deleteValueOpen = $state(false);
	let editValueOpen = $state(false);
	let labelsModalOpen = $state(false);
	let manifestMode: string = $state('env');

	let keyToDelete = $state('');
	let keyToEdit = $state('');
	let valueToEdit = $state('');

	const updateConfigLabels = graphql(`
		mutation updateConfigLabels(
			$name: String!
			$team: Slug!
			$env: String!
			$labels: [ResourceLabelInput!]!
		) {
			updateConfig(
				input: { name: $name, teamSlug: $team, environmentName: $env, labels: $labels }
			) {
				config {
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
		await updateConfigLabels.mutate({ name: configName, team: teamSlug, env: env, labels });
		if ($updateConfigLabels.errors) return;
		labelsModalOpen = false;
	};

	const updateConfigValue = graphql(`
		mutation updateConfigValue(
			$name: String!
			$team: Slug!
			$env: String!
			$value: ConfigValueInput!
		) {
			updateConfigValue(
				input: { environmentName: $env, name: $name, teamSlug: $team, value: $value }
			) {
				config {
					id
					values {
						name
						value
						encoding
					}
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
		await updateConfigValue.mutate({
			name: configName,
			team: teamSlug,
			env: env,
			value: {
				name: keyToEdit,
				value: valueToEdit
			}
		});

		if ($updateConfigValue.errors) {
			return;
		}

		editValueOpen = false;
		keyToEdit = '';
	};

	const removeConfigValue = graphql(`
		mutation removeConfigValue(
			$configName: String!
			$team: Slug!
			$env: String!
			$valueName: String!
		) {
			removeConfigValue(
				input: {
					environmentName: $env
					configName: $configName
					teamSlug: $team
					valueName: $valueName
				}
			) {
				config {
					id
					values {
						name
						value
						encoding
					}
					lastModifiedBy {
						name
						email
					}
					lastModifiedAt
				}
			}
		}
	`);

	const deleteValueFromConfig = async () => {
		if (keyToDelete == '') {
			return;
		}
		await removeConfigValue.mutate({
			configName: configName,
			team: teamSlug,
			env: env,
			valueName: keyToDelete
		});

		if ($removeConfigValue.errors) {
			return;
		}

		deleteValueOpen = false;
		keyToDelete = '';
	};

	const deleteMutation = graphql(`
		mutation deleteConfig($name: String!, $team: Slug!, $env: String!) {
			deleteConfig(input: { name: $name, teamSlug: $team, environmentName: $env }) {
				configDeleted
			}
		}
	`);

	const deleteConfig = async () => {
		await deleteMutation.mutate({
			name: configName,
			team: teamSlug,
			env: env
		});

		if ($deleteMutation.errors) {
			return;
		}

		await goto(consoleBase + '/team/' + teamSlug + '/configs');
	};

	const openDeleteModal = () => {
		deleteConfigOpen = true;
	};

	const openDeleteValueModal = (key: string) => {
		keyToDelete = key;
		deleteValueOpen = true;
	};

	const openEditValueModal = (key: string, value: string) => {
		if (updateReason) {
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

	const isBinaryValue = (entry: { encoding: string }): boolean => {
		return entry.encoding === ValueEncoding.BASE64;
	};

	const formatBinarySize = (base64Value: string): string => {
		const bytes = Math.floor((base64Value.length * 3) / 4);
		if (bytes < 1024) return `${bytes} B`;
		if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
		return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	};

	const downloadBinaryValue = (name: string, base64Value: string) => {
		const binaryString = atob(base64Value);
		const bytes = new Uint8Array(binaryString.length);
		for (let i = 0; i < binaryString.length; i++) {
			bytes[i] = binaryString.charCodeAt(i);
		}

		const blob = new Blob([bytes], { type: 'application/octet-stream' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = name;
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		URL.revokeObjectURL(url);
	};
</script>

<GraphErrors errors={$Config.errors} />

{#if $Config.fetching}
	<div class="loading-centered" role="status" aria-label="Loading">
		<Loader size="3xlarge" />
	</div>
{:else if config}
	<Confirm
		confirmText="Delete"
		variant="danger"
		bind:open={deleteConfigOpen}
		onconfirm={deleteConfig}
	>
		{#snippet header()}
			<Heading as="h2" size="large">Delete Config</Heading>
		{/snippet}
		<p>
			This will permanently delete the config named <b>{config.name}</b>
			from <b>{env}</b>.
		</p>
		{#if config.workloads.nodes.length > 0}
			<p>These workloads still reference the config:</p>
			<ul>
				{#each config.workloads.nodes as workload (workload.id)}
					<li>
						<WorkloadLink {workload} />
					</li>
				{/each}
			</ul>
			<br />
		{/if}

		Are you sure you want to delete this config?
	</Confirm>
	<Confirm
		confirmText="Delete key"
		variant="danger"
		bind:open={deleteValueOpen}
		onconfirm={deleteValueFromConfig}
	>
		{#snippet header()}
			<Heading as="h2" size="large">Delete Key From Config</Heading>
		{/snippet}
		<p>
			This will permanently delete the key <b>{keyToDelete}</b> from the config named
			<b>{config.name}</b>
			from <b>{env}</b>.
		</p>
		{#if config.workloads.nodes.length > 0}
			<p>These workloads reference the config:</p>
			<ul>
				{#each config.workloads.nodes as workload (workload.id)}
					<li>
						<WorkloadLink {workload} />
					</li>
				{/each}
			</ul>
			<br />
		{/if}

		Are you sure you want to delete <b>{keyToDelete}</b> from this config?
	</Confirm>

	<div class="layout-two-column">
		<div class="content">
			<section aria-labelledby="config-data-heading">
				<div class="section-header">
					<Heading as="h2" id="config-data-heading" size="medium" spacing>Config Data</Heading>
					<div class="header-buttons">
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

				<div class="table-scroll" role="region" aria-label="Configuration key-value pairs">
					<Table size="small">
						<Thead>
							<Tr>
								<Th>Key</Th>
								<Th>Value</Th>
								<Th align="right">Actions</Th>
							</Tr>
						</Thead>
						<Tbody>
							{#each config.values as entry (entry.name)}
								<Tr>
									<Td>
										<p class="key">
											{entry.name}
										</p>
									</Td>
									<Td>
										{#if isBinaryValue(entry)}
											<span class="binary-label">
												Binary data ({formatBinarySize(entry.value)})
											</span>
										{:else}
											<code class="value">
												{entry.value}
											</code>
										{/if}
									</Td>
									<Td style="width: 120px" align="right">
										<div class="buttons">
											{#if isBinaryValue(entry)}
												<Button
													size="small"
													variant="tertiary"
													title="Download binary value"
													onclick={() => downloadBinaryValue(entry.name, entry.value)}
													icon={DownloadIcon}
												/>
											{:else}
												<CopyButton
													activeText="Value copied"
													variant="action"
													size="small"
													copyText={entry.value}
												/>
												<ButtonWithDisabledReason
													size="small"
													variant="tertiary"
													aria-label="Edit config value"
													reason={updateReason}
													onclick={() => {
														openEditValueModal(entry.name, entry.value);
													}}
													icon={DocPencilIcon}
												/>
											{/if}
											<ButtonWithDisabledReason
												size="small"
												variant="tertiary-neutral"
												aria-label="Delete key and value"
												reason={updateReason}
												onclick={() => {
													openDeleteValueModal(entry.name);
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
					initial={config.values.map((v) => ({ name: v.name }))}
					{teamSlug}
					{env}
					{configName}
					disabledReason={updateReason}
				/>
			</section>
		</div>

		<div class="layout-sidebar">
			<ManifestCard
				title="Use this config"
				manifest={manifestMode === 'env'
					? `spec:\n  envFrom:\n    - configmap: ${configName}`
					: `spec:\n  filesFrom:\n    - configmap: ${configName}\n      mountPath: /var/run/configmaps/${configName}`}
			>
				<ToggleGroup size="small" value={manifestMode} onchange={(val) => (manifestMode = val)}>
					<ToggleGroupItem value="env">Environment</ToggleGroupItem>
					<ToggleGroupItem value="files">Files</ToggleGroupItem>
				</ToggleGroup>
			</ManifestCard>
			<Workloads workloads={config.workloads} />
			<Labels labels={config.labels ?? []} onEdit={() => (labelsModalOpen = true)} />
			<ResourceActivityCard resourceType="config" resource={config} />
		</div>
	</div>

	{#if labelsModalOpen}
		<LabelsEditorModal
			labels={config.labels}
			title="Edit config labels"
			access={{ targetID: config.id, permission: 'configs.update', scope: 'for these labels' }}
			errors={$updateConfigLabels.errors}
			onsave={saveLabels}
			onclose={() => (labelsModalOpen = false)}
		/>
	{/if}
{/if}
<Modal bind:open={editValueOpen} onclose={cancelEditValue} width="medium">
	{#snippet header()}
		<Heading as="h2" size="large">Editing Value of Key <i>{keyToEdit}</i></Heading>
	{/snippet}
	{#if ($Config.data?.team.environment.config.workloads.nodes ?? []).length > 0}
		<Alert variant="info" size="small">
			<BodyShort>
				Editing this config will cause a restart of the applications listed below.
			</BodyShort>
			<ul>
				{#each $Config.data?.team.environment.config.workloads.nodes ?? [] as workload (workload.id)}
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
