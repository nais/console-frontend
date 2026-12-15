<script lang="ts">
	import { Alert } from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { DataSource } from 'houdini/runtime/types';
	import { onDestroy } from 'svelte';
	import type { PageProps } from './$types';
	import AddMember from './AddMember.svelte';
	import TeamMembers from './TeamMembers.svelte';

	let { data }: PageProps = $props();
	let { Members } = $derived(data);
	let team = $derived($Members.data?.team);
	let filtersOpen = $state(false);
	let addMemberOpen = $state(false);

	let destroyed = false;
	onDestroy(() => (destroyed = true));

	let refresh = $state.raw<{
		store: typeof Members;
		warning?: string;
		details?: string[];
	} | null>(null);
	let currentRefresh = $derived(refresh?.store === Members ? refresh : null);

	function refetchAfterAdd() {
		refresh = null;
		Members.fetch({
			policy: 'CacheAndNetwork',
			variables: { ...$Members.variables! }
		});
	}

	async function refreshAfterChange(successMessage: string) {
		const store = Members;
		const teamSlug = data.teamSlug;
		const variables = $Members.variables;
		const attempt = { store };
		refresh = attempt;
		let details: string[] | undefined;
		try {
			if (variables?.team === teamSlug) {
				const result = await store.fetch({ policy: 'NetworkOnly', variables });
				if (destroyed || refresh !== attempt || Members !== store) return;
				if (
					result.source === DataSource.Network &&
					!result.errors?.length &&
					result.data?.team?.slug === teamSlug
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
	<TeamMembers
		{data}
		bind:filtersOpen
		onadd={() => (addMemberOpen = !addMemberOpen)}
		onchanged={refreshAfterChange}
	/>
{/key}
{#if team}
	<AddMember bind:open={addMemberOpen} team={team.slug} oncreated={refetchAfterAdd} />
{/if}
