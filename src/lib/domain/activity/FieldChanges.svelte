<script lang="ts">
	import { ReadMore } from '#lib/shadcn/ui/index.js';
	import ExternalLink from '#lib/ui/ExternalLink.svelte';

	let {
		fields
	}: {
		fields: ReadonlyArray<{
			field: string;
			oldValue?: string | null;
			newValue?: string | null;
		}>;
	} = $props();

	function isHttpUrl(value: string) {
		return /^https?:\/\/\S+$/i.test(value) && URL.canParse(value);
	}
</script>

{#snippet valueContent(value: string)}
	{#if value === ''}
		<span>Empty string</span>
	{:else if isHttpUrl(value)}
		<ExternalLink href={value}><code>{value}</code></ExternalLink>
	{:else}
		<code>{value}</code>
	{/if}
{/snippet}

{#snippet diffLine(value: string, label: string, marker: '-' | '+')}
	<div class={['diff-line', marker === '-' ? 'removed' : 'added']}>
		<dt>
			<span aria-hidden="true">{marker}</span>
			<span class="sr-only">{label}</span>
		</dt>
		<dd>{@render valueContent(value)}</dd>
	</div>
{/snippet}

<ReadMore header="Updated fields" size="small">
	<dl class="field-changes">
		{#each fields as field (field.field)}
			<div class="field-change">
				<dt><code>{field.field}</code></dt>
				<dd>
					{#if field.oldValue == null && field.newValue == null}
						Changed
					{:else}
						<dl class="values">
							{#if field.oldValue != null}
								{@render diffLine(
									field.oldValue,
									field.newValue != null ? 'Before' : 'Removed',
									'-'
								)}
							{/if}
							{#if field.newValue != null}
								{@render diffLine(field.newValue, field.oldValue != null ? 'After' : 'Added', '+')}
							{/if}
						</dl>
					{/if}
				</dd>
			</div>
		{/each}
	</dl>
</ReadMore>

<style>
	.field-changes {
		display: grid;
		gap: var(--nais-space-8);
		margin: var(--nais-space-4) 0;
		color: var(--foreground);
		overflow-wrap: anywhere;
	}

	.field-change {
		display: grid;
		min-width: 0;
		gap: var(--nais-space-4);
	}

	.field-change + .field-change {
		border-top: var(--sh-border-width) solid var(--border);
		padding-top: var(--nais-space-8);
	}

	dt {
		font-weight: var(--sh-font-weight-semibold);
	}

	dd {
		margin: 0;
		min-width: 0;
	}

	.values {
		display: grid;
		margin: 0;
	}

	.diff-line {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: var(--nais-space-8);
		padding: var(--nais-space-4) var(--nais-space-8);
		border-radius: var(--nais-radius-4);
	}

	.removed {
		background: var(--destructive-muted);
	}

	.added {
		background: var(--success-muted);
	}

	.removed dt {
		color: var(--destructive);
	}

	.added dt {
		color: var(--success);
	}

	.values dd {
		white-space: pre-wrap;
	}

	.values dt,
	code {
		font-family: var(--sh-font-family-mono);
		font-size: inherit;
	}
</style>
