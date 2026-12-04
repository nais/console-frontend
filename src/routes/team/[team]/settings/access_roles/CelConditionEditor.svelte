<script lang="ts">
	import { ErrorMessage, Label, Textarea } from '#lib/shadcn/ui/index.js';
	import { Compartment, EditorState, Transaction } from '@codemirror/state';
	import { EditorView } from '@codemirror/view';
	import { onMount, untrack } from 'svelte';
	import '../../../../../styles/highlight.css';
	import { celEditing } from './celEditor';

	let {
		value = $bindable(''),
		name,
		environments,
		error,
		disabled = false
	}: {
		value?: string;
		name: string;
		environments: readonly string[];
		error?: string;
		disabled?: boolean;
	} = $props();
	const description = 'The API validates and evaluates this expression.';
	const uid = $props.id();
	const labelID = `${uid}-cel-label`;
	const descriptionID = `${uid}-cel-description`;
	const errorID = `${uid}-cel-error`;
	let enhanced = $state(false);
	onMount(() => {
		enhanced = true;
	});

	function setupEditor(host: HTMLDivElement) {
		const field = new Compartment();
		const fieldAttributes = () => [
			EditorState.readOnly.of(disabled),
			EditorView.editable.of(!disabled),
			EditorView.contentAttributes.of({
				'aria-labelledby': labelID,
				'aria-describedby': error ? `${descriptionID} ${errorID}` : descriptionID,
				'aria-invalid': String(!!error),
				'aria-disabled': String(disabled)
			})
		];
		const view = new EditorView({
			parent: host,
			state: EditorState.create({
				doc: untrack(() => value),
				extensions: [
					celEditing(() => environments),
					field.of(untrack(fieldAttributes)),
					EditorView.updateListener.of((update) => {
						if (update.docChanged) value = update.state.doc.toString();
					})
				]
			})
		});

		$effect(() => {
			view.dispatch({ effects: field.reconfigure(fieldAttributes()) });
		});
		$effect(() => {
			if (value !== view.state.doc.toString()) {
				view.dispatch({
					changes: { from: 0, to: view.state.doc.length, insert: value },
					annotations: Transaction.addToHistory.of(false)
				});
			}
		});
		return () => view.destroy();
	}
</script>

{#if enhanced}
	<div class="field">
		<Label as="span" id={labelID}>CEL condition</Label>
		<div class="description" id={descriptionID}>
			{description} Press <kbd>Ctrl</kbd>+<kbd>Space</kbd> for suggestions.
		</div>
		<div class="editor" class:invalid={!!error} {@attach setupEditor}></div>
		<input type="hidden" {name} {value} {disabled} />
		{#if error}
			<div id={errorID} aria-live="polite"><ErrorMessage showIcon>{error}</ErrorMessage></div>
		{/if}
	</div>
{:else}
	<Textarea label="CEL condition" {description} {name} bind:value {error} {disabled} />
{/if}

<style>
	.field {
		display: grid;
		min-width: 0;
		gap: var(--nais-space-6);
	}
	.description {
		font-size: var(--sh-font-size-xs);
		color: var(--muted-foreground);
	}
	.editor {
		min-width: 0;
		border: var(--sh-border-width) solid var(--input);
		border-radius: var(--radius-sm);
		box-shadow: var(--sh-shadow-xs);
		background: var(--card);
	}
	.editor.invalid {
		border-color: var(--destructive);
	}
	.editor:focus-within {
		border-color: var(--ring);
		box-shadow: 0 0 0 var(--nais-space-2) color-mix(in srgb, var(--ring) 22%, transparent);
	}
	.editor :global(.cm-focused) {
		outline: none;
	}
	.editor :global(.cm-scroller) {
		font-family: var(--sh-font-family-mono);
		max-height: calc(12 * var(--sh-font-line-height-compact));
	}
	.editor :global(.cm-content) {
		min-height: calc(4 * var(--sh-font-line-height-compact) + 2 * var(--nais-space-8));
		padding: var(--nais-space-8) 0;
		font-size: var(--sh-font-size-sm);
		line-height: var(--sh-font-line-height-compact);
		caret-color: var(--foreground);
	}
	.editor :global(.cm-line) {
		padding: 0 var(--nais-space-12);
	}
	.editor :global(.cm-matchingBracket) {
		background: var(--secondary);
		outline: var(--sh-border-width) solid var(--border);
	}
	.editor :global(.cm-nonmatchingBracket) {
		background: var(--warning-muted);
		outline: var(--sh-border-width) solid var(--warning-border);
	}
	.editor :global(.cm-tooltip-autocomplete) {
		background: var(--popover);
		color: var(--popover-foreground);
		border: var(--sh-border-width) solid var(--border);
		border-radius: var(--radius-sm);
		box-shadow: var(--sh-shadow-xs);
	}
	.editor :global(.cm-tooltip-autocomplete li[aria-selected='true']) {
		background: var(--accent);
		color: var(--accent-foreground);
	}
</style>
