<script lang="ts">
	import { browser } from '$app/env';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { docURL } from '#lib/doc.js';
	import ExternalLink from '#lib/ui/ExternalLink.svelte';
	import { Alert, BodyLong, Button, ErrorMessage, TextField } from '#lib/shadcn/ui/index.js';
	import type { PageProps } from './$types';

	let { form, data }: PageProps = $props();
	let name = $state('');
	const confirmed = $derived(!browser || name === page.params.env + '/' + page.params.valkey);

	const { DeleteValkeyData } = $derived(data);

	let usesCount = $derived(
		$DeleteValkeyData.data?.team.environment.valkey.access.pageInfo.totalCount ?? 0
	);
</script>

{#if usesCount > 0}
	<Alert variant="warning">
		This Valkey instance is currently <a
			href={resolve('/(console)/team/[team]/[env]/valkey/[valkey]', {
				team: data.teamSlug,
				env: page.params.env ?? '',
				valkey: page.params.valkey ?? ''
			})}
		>
			used by {usesCount} workload{usesCount > 1 ? 's' : ''}
		</a>.
	</Alert>
{/if}

<BodyLong style="margin-bottom: var(--nais-space-16);">
	You should remove all references to this Valkey instance from your workloads before deletion. See
	the
	<ExternalLink href={docURL('/persistence/valkey/how-to/delete/')}>
		Nais documentation
	</ExternalLink> for details.
</BodyLong>

{#if form?.error}
	<ErrorMessage>{form.error}</ErrorMessage>
{/if}

<form method="POST" use:enhance>
	<TextField
		name="name"
		bind:value={name}
		label="Confirm deletion by typing {page.params.env}/{page.params.valkey}"
	/>
	<Button type="submit" variant="danger" disabled={!confirmed}>Delete Valkey</Button>
</form>

<style>
	form {
		max-width: 400px;
	}

	form :global(> *) {
		margin-bottom: var(--nais-space-16);
	}
</style>
