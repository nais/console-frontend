<script lang="ts">
	import { ErrorMessage, Label, Textarea } from '#lib/shadcn/ui/index.js';
	import { onMount } from 'svelte';
	import HighlightEditable from 'svelte-highlight/HighlightEditable.svelte';
	import cel from 'svelte-highlight/languages/cel';
	import '../../../../../styles/highlight.css';

	let {
		value = $bindable(''),
		name,
		error,
		disabled = false
	}: { value?: string; name: string; error?: string; disabled?: boolean } = $props();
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
		// The highlighter forwards attributes to <pre>, not to the editable control.
		const control = host.querySelector('code');
		if (!control) return;
		control.setAttribute('role', 'textbox');
		control.setAttribute('aria-labelledby', labelID);
		control.setAttribute('aria-multiline', 'true');
		$effect(() => {
			control.setAttribute(
				'aria-describedby',
				error ? `${descriptionID} ${errorID}` : descriptionID
			);
			control.setAttribute('aria-invalid', String(!!error));
			control.setAttribute('aria-disabled', String(disabled));
		});

		function keepTabNavigation(event: KeyboardEvent) {
			// This is a form field: let Tab and Shift+Tab move focus instead of indenting.
			if (event.key === 'Tab') event.stopImmediatePropagation();
		}
		const repaintReplacedLine = (event: Event) => {
			if (event instanceof InputEvent && event.isComposing) return;
			// Native edits can replace the editor's only line span with bare text or a
			// placeholder <br> after deleting the last character. Force a line rebuild.
			if (control.childNodes.length === 1 && !(control.firstChild instanceof HTMLSpanElement)) {
				control.append(document.createTextNode(''));
			}
		};
		control.addEventListener('keydown', keepTabNavigation, true);
		control.addEventListener('input', repaintReplacedLine, true);
		control.addEventListener('compositionend', repaintReplacedLine, true);
		return () => {
			control.removeEventListener('keydown', keepTabNavigation, true);
			control.removeEventListener('input', repaintReplacedLine, true);
			control.removeEventListener('compositionend', repaintReplacedLine, true);
		};
	}
</script>

{#if enhanced}
	<div class="field">
		<Label as="span" id={labelID}>CEL condition</Label>
		<div class="description" id={descriptionID}>{description}</div>
		<div class="editor" class:invalid={!!error} {@attach setupEditor}>
			<HighlightEditable language={cel} bind:code={value} readonly={disabled} />
		</div>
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
		overflow: hidden;
	}
	.editor.invalid {
		border-color: var(--destructive);
	}
	.editor:focus-within {
		border-color: var(--ring);
		box-shadow: 0 0 0 var(--nais-space-2) color-mix(in srgb, var(--ring) 22%, transparent);
	}
	.editor :global(pre) {
		margin: 0;
		max-height: calc(12 * var(--sh-font-line-height-compact));
	}
	.editor :global(code.hljs) {
		box-sizing: border-box;
		min-height: calc(4 * var(--sh-font-line-height-compact) + 2 * var(--nais-space-8));
		padding: var(--nais-space-8) var(--nais-space-12);
		line-height: var(--sh-font-line-height-compact);
		white-space: pre;
		width: max-content;
		min-width: 100%;
		overflow: visible;
	}
	.editor :global(code:focus) {
		outline: none;
	}
</style>
