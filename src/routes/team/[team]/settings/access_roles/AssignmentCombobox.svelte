<script module lang="ts">
	export type AssignmentOption = {
		id: string;
		label: string;
		group?: string;
		details?: string;
		disabled?: boolean;
	};
</script>

<script lang="ts">
	import { BodyShort, Button, TextField } from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { Combobox } from 'bits-ui';
	import { SvelteMap } from 'svelte/reactivity';

	let {
		id,
		label,
		listLabel,
		description,
		placeholder,
		preview = false,
		options,
		query,
		value = '',
		open = $bindable(false),
		disabled = false,
		loading = false,
		errors,
		status,
		action,
		onopenchange,
		onquery,
		onselect
	}: {
		id?: string;
		label: string;
		listLabel: string;
		description?: string;
		placeholder?: string;
		preview?: boolean;
		options: readonly AssignmentOption[];
		query: string;
		value?: string;
		open?: boolean;
		disabled?: boolean;
		loading?: boolean;
		errors?: { message: string }[] | null;
		status?: string;
		action?: { label: string; run: () => void };
		onopenchange?: (open: boolean) => void;
		onquery: (query: string) => void;
		onselect: (id: string) => void;
	} = $props();

	const uid = $props.id();
	let input = $state<HTMLInputElement | null>(null);
	let popup = $state<HTMLDivElement | null>(null);
	let activeID = $state('');
	const activeOption = $derived(
		preview ? options.find((option) => option.id === activeID) : undefined
	);
	const groups = $derived.by(() => {
		const groups = new SvelteMap<string, AssignmentOption[]>();
		for (const option of options) {
			const key = option.group ?? '';
			const entries = groups.get(key);
			if (entries) entries.push(option);
			else groups.set(key, [option]);
		}
		return [...groups];
	});

	function setOpen(next: boolean) {
		open = next;
		if (!next) activeID = '';
		onopenchange?.(next);
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key !== 'Tab' || event.shiftKey || !open) return;
		const button = popup?.querySelector<HTMLButtonElement>('button:not(:disabled)');
		if (!button) return;
		event.preventDefault();
		button.focus();
	}
</script>

{#snippet item(option: AssignmentOption)}
	<Combobox.Item
		value={option.id}
		label={option.label}
		aria-label={option.label}
		aria-describedby={option.details ? `${uid}-${option.id}-details` : undefined}
		aria-disabled={loading || option.disabled || undefined}
		disabled={loading || option.disabled}
		onpointerenter={() => {
			if (preview) activeID = option.id;
		}}
		onpointermove={(event) => {
			if (loading || option.disabled) event.preventDefault();
		}}
		onHighlight={() => {
			if (preview) activeID = option.id;
		}}
	>
		{option.label}
		{#if option.details}
			<span class="sr-only" id={`${uid}-${option.id}-details`}>{option.details}</span>
		{/if}
	</Combobox.Item>
{/snippet}

<div
	onfocusout={(event) => {
		if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)))
			setOpen(false);
	}}
>
	<Combobox.Root
		type="single"
		{value}
		allowDeselect={false}
		open={open && !disabled}
		onOpenChange={setOpen}
		inputValue={query}
		{disabled}
		onValueChange={onselect}
	>
		<Combobox.Input
			{id}
			bind:ref={input}
			autocomplete="off"
			onfocus={() => setOpen(true)}
			onclick={() => setOpen(true)}
			onkeydown={handleKeydown}
			oninput={(event) => {
				setOpen(true);
				onquery(event.currentTarget.value);
			}}
		>
			{#snippet child({ props })}
				<TextField {...props} {label} {description} {placeholder} value={query} />
			{/snippet}
		</Combobox.Input>
		<Combobox.Content
			align="start"
			sideOffset={6}
			onInteractOutside={(event) => {
				if (event.target instanceof Node && popup?.contains(event.target)) event.preventDefault();
			}}
			onEscapeKeydown={() => {
				if (document.activeElement !== input) input?.focus();
			}}
		>
			{#snippet child({ props, wrapperProps })}
				<div {...wrapperProps}>
					<div
						bind:this={popup}
						class="picker-popup"
						class:with-preview={preview && options.length > 0}
					>
						<div class="picker-results">
							<div {...props} class="picker-options" aria-label={listLabel}>
								<Combobox.Viewport>
									{#each groups as [group, choices] (group)}
										{#if group}
											<Combobox.Group>
												<Combobox.GroupHeading class="picker-group">{group}</Combobox.GroupHeading>
												{#each choices as option (option.id)}
													{@render item(option)}
												{/each}
											</Combobox.Group>
										{:else}
											{#each choices as option (option.id)}
												{@render item(option)}
											{/each}
										{/if}
									{/each}
								</Combobox.Viewport>
							</div>
							{#if !status && options.length && !loading}
								<BodyShort role="status" class="sr-only">
									{`${options.length} ${options.length === 1 ? 'result' : 'results'} shown.`}
								</BodyShort>
							{/if}
							{#if status || errors?.length || action}
								<div class="picker-feedback">
									<GraphErrors {errors} />
									{#if status}
										<BodyShort role="status">{status}</BodyShort>
									{/if}
									{#if action}
										<Button
											type="button"
											variant="secondary"
											size="small"
											disabled={disabled || loading}
											onclick={() => {
												input?.focus();
												action.run();
											}}
										>
											{action.label}
										</Button>
									{/if}
								</div>
							{/if}
						</div>
						{#if preview && options.length}
							<div class="picker-preview" aria-hidden="true">
								{#if activeOption}
									<BodyShort><strong>{activeOption.label}</strong></BodyShort>
									<BodyShort size="small">
										{activeOption.details || 'No description available.'}
									</BodyShort>
								{:else}
									<BodyShort size="small">Highlight a role to see its description.</BodyShort>
								{/if}
							</div>
						{/if}
					</div>
				</div>
			{/snippet}
		</Combobox.Content>
	</Combobox.Root>
</div>

<style>
	.picker-popup {
		display: flex;
		flex-direction: column;
		inline-size: min(var(--bits-floating-anchor-width), var(--bits-floating-available-width));
		max-block-size: min(var(--sh-popover-max-width), var(--bits-floating-available-height));
		box-sizing: border-box;
		padding: var(--nais-space-4);
		border: var(--sh-border-width) solid var(--border);
		border-radius: var(--radius-sm);
		background: var(--popover);
		color: var(--popover-foreground);
		box-shadow: var(--sh-shadow-lg);
	}
	.picker-options {
		z-index: 50;
		min-block-size: 0;
	}
	.picker-results {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-block-size: 0;
		min-inline-size: 0;
	}
	.picker-popup.with-preview {
		flex-direction: row;
	}
	.picker-preview {
		flex: 0 0 42%;
		min-inline-size: 0;
		padding: var(--nais-space-12);
		border-inline-start: var(--sh-border-width) solid var(--border);
		overflow-wrap: anywhere;
		overflow: auto;
		overscroll-behavior: contain;
	}
	.picker-options :global(.picker-group) {
		padding: var(--nais-space-8) var(--nais-space-12);
		color: var(--muted-foreground);
		font-size: var(--sh-font-size-caption);
		font-weight: var(--sh-font-weight-bold);
		text-transform: uppercase;
	}
	.picker-options :global([role='group'] + [role='group']) {
		margin-block-start: var(--nais-space-4);
		border-block-start: var(--sh-border-width) solid var(--border);
	}
	.picker-options :global([data-combobox-viewport]),
	.picker-feedback {
		overflow: auto;
		overscroll-behavior: contain;
	}
	.picker-options :global([role='option']) {
		cursor: pointer;
		padding: var(--nais-space-8) var(--nais-space-12);
		border-radius: var(--radius-sm);
		font-size: var(--sh-font-size-sm);
		overflow-wrap: anywhere;
	}
	.picker-options :global([role='group'] [role='option']) {
		padding-inline-start: var(--nais-space-20);
	}
	.picker-options :global([data-highlighted]) {
		background: var(--accent);
		color: var(--accent-foreground);
	}
	.picker-options :global([role='option'][data-disabled]) {
		cursor: default;
		color: var(--muted-foreground);
	}
	.picker-feedback {
		padding: var(--nais-space-4) var(--nais-space-8);
	}
	@media (max-width: 767px) {
		.picker-popup.with-preview {
			flex-direction: column;
		}
		.picker-preview {
			flex: 0 0 auto;
			max-block-size: min(
				calc(var(--sh-popover-max-width) / 3),
				calc(var(--bits-floating-available-height) / 3)
			);
			border-inline-start: none;
			border-block-start: var(--sh-border-width) solid var(--border);
		}
	}
</style>
