<script lang="ts">
	import { graphql, type AdminStsConfiguration$result } from '$houdini';
	import { PlusIcon, TrashIcon } from '#lib/icons/index.js';
	import { Alert, Button, Heading, TextField } from '#lib/shadcn/ui/index.js';
	import { tick, untrack } from 'svelte';

	type Configuration = AdminStsConfiguration$result['admin']['stsConfiguration'];
	type Issuer = Configuration['externalSubjectTokenIssuers'][number];

	let { environment, configuration }: { environment: string; configuration: Configuration } =
		$props();
	const id = $props.id();
	let nextId = 0;
	const makeRows = (issuers: readonly Issuer[]) =>
		issuers.map(({ alias, issuerURL, discoveryURL }) => ({
			id: nextId++,
			alias,
			issuerURL,
			discoveryURL: discoveryURL ?? ''
		}));
	let saved = $state.raw(untrack(() => configuration));
	let rows = $state(untrack(() => makeRows(configuration.externalSubjectTokenIssuers)));
	let saving = $state(false);
	let error = $state('');
	let notice = $state('');
	const addButtonId = `${id}-add`;
	let issuers = $derived(
		rows.map(({ alias, issuerURL, discoveryURL }) => ({
			alias,
			issuerURL,
			discoveryURL: discoveryURL || null
		}))
	);
	let dirty = $derived(
		issuers.length !== saved.externalSubjectTokenIssuers.length ||
			issuers.some(
				(issuer, index) =>
					issuer.alias !== saved.externalSubjectTokenIssuers[index]?.alias ||
					issuer.issuerURL !== saved.externalSubjectTokenIssuers[index]?.issuerURL ||
					issuer.discoveryURL !== saved.externalSubjectTokenIssuers[index]?.discoveryURL
			)
	);

	const update = graphql(`
		mutation AdminUpdateStsConfiguration($input: UpdateStsConfigurationInput!) {
			updateStsConfiguration(input: $input) {
				configuration {
					revision
					externalSubjectTokenIssuers {
						alias
						issuerURL
						discoveryURL
					}
				}
			}
		}
	`);

	async function addIssuer() {
		const rowId = nextId++;
		rows.push({ id: rowId, alias: '', issuerURL: '', discoveryURL: '' });
		await tick();
		document.getElementById(`${id}-alias-${rowId}`)?.focus();
	}

	async function removeIssuer(rowId: number) {
		const index = rows.findIndex((row) => row.id === rowId);
		rows = rows.filter((row) => row.id !== rowId);
		const next = rows[index] ?? rows[index - 1];
		await tick();
		document.getElementById(next ? `${id}-alias-${next.id}` : addButtonId)?.focus();
	}

	function reset() {
		rows = makeRows(saved.externalSubjectTokenIssuers);
		error = '';
		notice = '';
	}

	function discard() {
		reset();
		document.getElementById(addButtonId)?.focus();
	}

	async function save(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
		event.preventDefault();
		if (saving || !dirty) return;
		const restoreFocus = event.currentTarget.contains(document.activeElement);
		saving = true;
		error = '';
		notice = '';
		try {
			const result = await update.mutate({
				input: { environment, revision: saved.revision, externalSubjectTokenIssuers: issuers }
			});
			const payload = result.data?.updateStsConfiguration;
			if (result.errors?.length || !payload?.configuration) {
				error = result.errors?.[0]?.message ?? 'Could not save the STS configuration.';
				return;
			}
			saved = payload.configuration;
			reset();
			notice = `Issuer settings saved for ${environment}.`;
		} catch {
			error = 'Could not save the STS configuration. Check your connection and try again.';
		} finally {
			saving = false;
			if (restoreFocus) {
				await tick();
				if (document.activeElement === document.body) {
					document.getElementById(addButtonId)?.focus();
				}
			}
		}
	}
</script>

<form onsubmit={save} aria-labelledby={`${id}-heading`}>
	<div class="editor-header">
		<Heading id={`${id}-heading`} as="h3">{environment}</Heading>
		<Button
			id={addButtonId}
			type="button"
			variant="secondary"
			size="small"
			disabled={saving || rows.length >= 50}
			onclick={addIssuer}
		>
			<PlusIcon aria-hidden="true" /> Add issuer
		</Button>
	</div>

	{#each rows as row, index (row.id)}
		<fieldset class="issuer" disabled={saving}>
			<legend class="sr-only">Issuer {index + 1}</legend>
			<TextField
				id={`${id}-alias-${row.id}`}
				label="Alias"
				size="small"
				bind:value={row.alias}
				placeholder="identity"
				pattern={'[A-Za-z0-9][A-Za-z0-9._\\-]{0,62}'}
				title="Start with a letter or digit. Use up to 63 letters, digits, dots, underscores or hyphens."
				maxlength={63}
				required
			/>
			<TextField
				label="Issuer URL"
				size="small"
				type="url"
				bind:value={row.issuerURL}
				placeholder="https://identity.example.com"
				maxlength={2048}
				required
			/>
			<TextField
				label="Discovery URL (optional)"
				size="small"
				type="url"
				bind:value={row.discoveryURL}
				placeholder="https://example.com/.well-known/openid-configuration"
				maxlength={2048}
			/>
			<Button
				type="button"
				variant="tertiary"
				size="icon-sm"
				aria-label={`Remove issuer ${row.alias || index + 1}`}
				onclick={() => removeIssuer(row.id)}
			>
				<TrashIcon aria-hidden="true" />
			</Button>
		</fieldset>
	{:else}
		<p class="empty">No issuers configured.</p>
	{/each}

	{#if error}<Alert variant="error">{error}</Alert>{/if}
	{#if notice}<Alert variant="success">{notice}</Alert>{/if}

	{#if dirty || saving}
		<div class="actions">
			<Button type="submit" size="small" loading={saving} disabled={saving}>Save changes</Button>
			<Button type="button" variant="tertiary" size="small" disabled={saving} onclick={discard}>
				Discard changes
			</Button>
		</div>
	{/if}
</form>

<style>
	form {
		display: grid;
		gap: var(--nais-space-12);
	}

	.editor-header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--nais-space-8);
	}

	.empty {
		margin: 0;
		color: var(--muted-foreground);
	}

	.issuer {
		display: grid;
		grid-template-columns: minmax(0, 1fr) repeat(2, minmax(0, 2fr)) auto;
		align-items: end;
		gap: var(--nais-space-12);
		min-width: 0;
		margin: 0;
		padding: var(--nais-space-12) 0 0;
		border: 0;
		border-top: 1px solid var(--border);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--nais-space-8);
	}

	@media (max-width: 600px) {
		.issuer {
			grid-template-columns: minmax(0, 1fr);
			justify-items: stretch;
		}
	}
</style>
