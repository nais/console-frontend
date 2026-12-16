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
		issuers.map(({ alias, issuerURL }) => ({ id: nextId++, alias, issuerURL }));
	let saved = $state.raw(untrack(() => configuration));
	let rows = $state(untrack(() => makeRows(configuration.externalSubjectTokenIssuers)));
	let saving = $state(false);
	let error = $state('');
	let notice = $state('');
	const addButtonId = `${id}-add`;
	let issuers = $derived(rows.map(({ alias, issuerURL }) => ({ alias, issuerURL })));
	let dirty = $derived(
		issuers.length !== saved.externalSubjectTokenIssuers.length ||
			issuers.some(
				(issuer, index) =>
					issuer.alias !== saved.externalSubjectTokenIssuers[index]?.alias ||
					issuer.issuerURL !== saved.externalSubjectTokenIssuers[index]?.issuerURL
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
					}
				}
			}
		}
	`);

	async function addIssuer() {
		const rowId = nextId++;
		rows.push({ id: rowId, alias: '', issuerURL: '' });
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

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (saving || !dirty) return;
		saving = true;
		error = '';
		notice = '';
		try {
			const result = await update.mutate({
				input: { environment, revision: saved.revision, externalSubjectTokenIssuers: issuers }
			});
			const configuration = result.data?.updateStsConfiguration?.configuration;
			if (result.errors?.length || !configuration) {
				error = result.errors?.[0]?.message ?? 'Could not save the STS configuration.';
				return;
			}
			saved = configuration;
			reset();
			notice = `External subject-token issuers saved for ${environment}.`;
		} catch {
			error = 'Could not save the STS configuration. Check your connection and try again.';
		} finally {
			saving = false;
		}
	}
</script>

<form onsubmit={save} aria-labelledby={`${id}-heading`}>
	<Heading id={`${id}-heading`} as="h3">External subject-token issuers for {environment}</Heading>
	<p>
		Add identity providers whose tokens can be exchanged by STS. Give each issuer a unique alias and
		enter its exact HTTPS issuer URL, including any port or trailing slash.
	</p>

	{#each rows as row, index (row.id)}
		<fieldset class="issuer" disabled={saving}>
			<legend>Issuer {index + 1}</legend>
			<TextField
				id={`${id}-alias-${row.id}`}
				label="Alias"
				bind:value={row.alias}
				placeholder="identity"
				pattern={'[A-Za-z0-9][A-Za-z0-9._\\-]{0,62}'}
				title="Start with a letter or digit. Use up to 63 letters, digits, dots, underscores or hyphens."
				maxlength={63}
				required
			/>
			<TextField
				label="Issuer URL"
				type="url"
				bind:value={row.issuerURL}
				placeholder="https://identity.example.com"
				maxlength={2048}
				required
			/>
			<Button
				type="button"
				variant="tertiary"
				aria-label={`Remove issuer ${row.alias || index + 1}`}
				onclick={() => removeIssuer(row.id)}
			>
				<TrashIcon aria-hidden="true" />
			</Button>
		</fieldset>
	{:else}
		<p>No external issuers configured.</p>
	{/each}

	<div class="actions">
		<Button
			id={addButtonId}
			type="button"
			variant="secondary"
			disabled={saving || rows.length >= 50}
			onclick={addIssuer}
		>
			<PlusIcon aria-hidden="true" /> Add external issuer
		</Button>
	</div>

	{#if error}<Alert variant="error">{error}</Alert>{/if}
	{#if notice}<Alert variant="success">{notice}</Alert>{/if}

	<div class="actions">
		<Button type="submit" loading={saving} disabled={!dirty || saving}>Save changes</Button>
		<Button type="button" variant="tertiary" disabled={!dirty || saving} onclick={reset}>
			Discard changes
		</Button>
	</div>
</form>

<style>
	form {
		display: grid;
		gap: var(--nais-space-16);
	}

	.issuer {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) auto;
		align-items: end;
		gap: var(--nais-space-12);
		min-width: 0;
		margin: 0;
		padding: var(--nais-space-12);
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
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
