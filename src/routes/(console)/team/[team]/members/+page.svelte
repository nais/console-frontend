<script lang="ts">
	import { Alert } from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { DataSource } from 'houdini/runtime/types';
	import { onDestroy } from 'svelte';
	import type { PageProps } from './$types';
	import TeamMembers from './TeamMembers.svelte';

	let { data }: PageProps = $props();
	let { Members } = $derived(data);
	let filtersOpen = $state(false);

	let destroyed = false;
	onDestroy(() => (destroyed = true));

	let refresh = $state.raw<{
		store: typeof Members;
		warning?: string;
		details?: string[];
	} | null>(null);
	let currentRefresh = $derived(refresh?.store === Members ? refresh : null);

	const fetchMembers: typeof fetch = async (input, init) => {
		const response = await fetch(input, init);
		if (response.ok) {
			const payload: { data?: { team?: { members?: unknown } }; errors?: unknown[] } =
				await response.clone().json();
			if (!payload?.errors?.length && !payload?.data?.team?.members) {
				throw new Error('The API did not return the member connection.');
			}
		}
		return response;
	};

	async function refreshAfterChange(successMessage: string) {
		const store = Members;
		const teamSlug = data.teamSlug;
		const variables = $Members.variables;
		const attempt = { store };
		refresh = attempt;
		let details: string[] | undefined;
		try {
			if (variables?.team === teamSlug) {
				const result = await store.fetch({ policy: 'NetworkOnly', variables, fetch: fetchMembers });
				if (destroyed || refresh !== attempt || Members !== store) return;
				if (
					result.source === DataSource.Network &&
					!result.errors?.length &&
					result.data?.team?.slug === teamSlug &&
					result.data.team.members
				) {
					refresh = null;
					return;
				}
				details = result.errors?.map(({ message }) => message);
			}
		} catch (error) {
			console.error('Unable to refresh team members after a change:', error);
		}
		if (!destroyed && refresh === attempt && Members === store) {
			refresh = {
				store,
				warning: `${successMessage}, but the member list could not be refreshed. Reload the page to see the current list.`,
				details
			};
		}
	}
</script>

{#if currentRefresh?.warning}
	<Alert variant="warning">
		{currentRefresh.warning}
		{#each new Set(currentRefresh.details) as detail (detail)}
			<div>{detail}</div>
		{/each}
	</Alert>
{:else if !currentRefresh}
	<GraphErrors errors={$Members.errors} />
{/if}

{#key data.teamSlug}
	<TeamMembers {data} bind:filtersOpen onchanged={refreshAfterChange} />
{/key}
