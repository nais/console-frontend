<script lang="ts">
	import type { InstanceGroupDetail$result } from '$houdini';
	import Collection from '#lib/ui/Collection.svelte';
	import ButtonWithDisabledReason from '#lib/ui/ButtonWithDisabledReason.svelte';
	import { Button, CopyButton } from '#lib/shadcn/ui/index.js';
	import { EyeIcon, EyeSlashIcon } from '#lib/icons/index.js';

	type EnvironmentVariable =
		InstanceGroupDetail$result['team']['environment']['application']['instanceGroups'][number]['environmentVariables'][number];

	interface Props {
		envVars: EnvironmentVariable[];
		revealReason: (secretName: string) => string | undefined;
		revealedSecretValues: (secretName: string) => ReadonlyMap<string, string> | undefined;
		onReveal: (secretName: string) => void;
		onHideAll: () => void;
	}

	let { envVars, revealReason, revealedSecretValues, onReveal, onHideAll }: Props = $props();

	const hasRevealedValues = $derived(
		envVars.some(
			(env) => env.source.kind === 'SECRET' && revealedSecretValues(env.source.name)?.has(env.name)
		)
	);

	function sourceLabel(kind: EnvironmentVariable['source']['kind']): string {
		if (kind === 'SECRET') return 'Secret';
		if (kind === 'CONFIG') return 'Config';
		if (kind === 'SPEC') return 'Application manifest';
		return 'Nais';
	}
</script>

{#if envVars.length > 0}
	<section class="section">
		<Collection title="Environment Variables" count={envVars.length} level="h3">
			{#snippet actions()}
				{#if hasRevealedValues}
					<Button size="xsmall" variant="tertiary" icon={EyeSlashIcon} onclick={onHideAll}>
						Hide secret values
					</Button>
				{/if}
			{/snippet}
			<ul class="instancegroup-list env-list">
				{#each envVars as env, i (i)}
					{const value = $derived(
						env.source.kind === 'SECRET'
							? revealedSecretValues(env.source.name)?.get(env.name)
							: env.value
					)}
					<li class="instancegroup-list-item env-item">
						<div class="instancegroup-list-cell env-cell env-name-cell">
							<span class="instancegroup-list-label">Name</span>
							<code>{env.name}</code>
						</div>

						<div class="instancegroup-list-cell env-cell env-value-cell">
							<span class="instancegroup-list-label">Value</span>
							{#if env.source.kind === 'SECRET' && value === undefined}
								<span class="env-value">
									<span class="masked">••••••••••••••••</span>
									<ButtonWithDisabledReason
										size="xsmall"
										variant="tertiary-neutral"
										icon={EyeIcon}
										aria-label="Reveal value for {env.name}"
										reason={revealReason(env.source.name)}
										onclick={() => onReveal(env.source.name)}
									/>
								</span>
							{:else if value != null}
								<span class="env-value">
									<code>{value}</code>
									<CopyButton size="xsmall" copyText={value} />
								</span>
							{:else}
								<span class="muted">-</span>
							{/if}
						</div>

						<div class="instancegroup-list-cell env-cell env-source-cell">
							<span class="instancegroup-list-label">Source</span>
							<span class="source">
								{sourceLabel(env.source.kind)}
								{#if (env.source.kind === 'SECRET' || env.source.kind === 'CONFIG') && env.source.name}
									/ {env.source.name}
								{/if}
							</span>
						</div>
					</li>
				{/each}
			</ul>
		</Collection>
	</section>
{/if}

<style>
	.section {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-16);
		width: 100%;
	}

	.env-list {
		--instancegroup-list-columns: minmax(0, 2fr) minmax(0, 2fr) minmax(0, 1.6fr);
	}

	.masked {
		color: var(--muted-foreground);
		user-select: none;
		flex: 1 1 auto;
		min-width: 0;
	}

	.env-value {
		display: flex;
		align-items: flex-start;
		gap: var(--nais-space-4);
		min-width: 0;
	}

	.env-cell code {
		font-size: var(--sh-font-size-sm);
		color: var(--foreground);
		white-space: normal;
		overflow-wrap: anywhere;
		word-break: break-word;
	}

	.source {
		color: var(--muted-foreground);
		font-size: var(--sh-font-size-sm);
		white-space: normal;
		overflow-wrap: anywhere;
		word-break: break-word;
	}

	.muted {
		color: var(--muted-foreground);
	}

	.env-value :global(button) {
		flex-shrink: 0;
	}
</style>
