<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { graphql } from '$houdini';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import IconLabel from '#lib/ui/IconLabel.svelte';
	import SurfaceCard from '#lib/ui/SurfaceCard.svelte';
	import { Loader } from '#lib/shadcn/ui/index.js';
	import { PadlockLockedIcon } from '#lib/icons/index.js';

	const secrets = graphql(`
		query WorkloadSecrets($name: String!, $team: Slug!, $env: String!) {
			team(slug: $team) {
				slug
				environment(name: $env) {
					environment {
						name
					}
					workload(name: $name) {
						secrets {
							edges {
								node {
									id
									name
								}
							}
						}
					}
				}
			}
		}
	`);

	interface Props {
		environment: string;
		workload: string;
		teamSlug: string;
	}

	let { environment, workload, teamSlug }: Props = $props();

	$effect(() => {
		secrets.fetch({
			variables: {
				name: workload,
				team: teamSlug,
				env: environment
			}
		});
	});
</script>

<GraphErrors errors={$secrets.errors} />

{#if $secrets.fetching}
	<SurfaceCard title="Secrets">
		<Loader />
	</SurfaceCard>
{:else if $secrets.data && $secrets.data.team.environment.workload.secrets.edges.length > 0}
	<SurfaceCard title="Secrets">
		<div class="list">
			{#each $secrets.data.team.environment.workload.secrets.edges as secret (secret.node.id)}
				<IconLabel
					label={secret.node.name}
					icon={PadlockLockedIcon}
					href="{consoleBase}/team/{$secrets.data.team.slug}/{$secrets.data.team.environment
						.environment.name}/secret/{secret.node.name}"
				/>
			{/each}
		</div>
	</SurfaceCard>
{/if}

<style>
	.list {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-4);
		align-items: start;
	}
</style>
