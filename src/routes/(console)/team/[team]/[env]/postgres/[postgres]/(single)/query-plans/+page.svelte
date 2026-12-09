<script lang="ts">
	import { page } from '$app/state';
	import PostgresQueryPlans from '#lib/domain/postgres/PostgresQueryPlans.svelte';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { BodyShort } from '#lib/shadcn/ui/index.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let { PostgresQueryPlans: query } = $derived(data);
	let postgres = $derived($query.data?.team.environment.postgres);
</script>

<GraphErrors errors={$query.errors} />
{#if postgres && !$query.errors?.length}
	{#key postgres.id}
		<PostgresQueryPlans
			team={page.params.team!}
			environment={page.params.env!}
			tenant={page.data.tenantName ?? ''}
			name={page.params.postgres!}
			postgresId={postgres.id}
			autoExplain={postgres.autoExplain}
		/>
	{/key}
{:else if !$query.errors?.length}
	<BodyShort>Query plans are unavailable for this Postgres.</BodyShort>
{/if}
