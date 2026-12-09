<script lang="ts">
	import { checkActionAccess } from '#lib/domain/access/actionAccess.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import ButtonWithDisabledReason from '#lib/ui/ButtonWithDisabledReason.svelte';
	import { BodyShort, Button, Heading, Modal } from '#lib/shadcn/ui/index.js';
	import { onDestroy, untrack } from 'svelte';
	import LabelRows from './LabelRows.svelte';
	import {
		labelRowsHaveErrors,
		toLabelInput,
		toLabelRows,
		type Label,
		type LabelRow
	} from './labels';

	interface Props {
		labels: readonly Label[];
		title?: string;
		errors?: { message: string }[] | null;
		access?: { targetID: string; permission: string; scope: string };
		onsave: (labels: Label[]) => void | Promise<void>;
		onclose: () => void;
	}

	let { labels, title = 'Edit labels', errors = null, access, onsave, onclose }: Props = $props();

	let open = $state(true);
	let saving = $state(false);
	let denied = $state<{ draft: string; targetID: string; reason: string }>();
	let destroyed = false;
	onDestroy(() => {
		destroyed = true;
	});

	let rows = $state<LabelRow[]>(
		untrack(() => {
			const seeded = toLabelRows(labels);
			return seeded.length > 0 ? seeded : [{ key: '', value: '' }];
		})
	);

	let hasErrors = $derived(labelRowsHaveErrors(rows));
	const draftKey = $derived(JSON.stringify(toLabelInput(rows)));
	const disabledReason = $derived(
		denied?.targetID === access?.targetID && denied?.draft === draftKey ? denied.reason : undefined
	);

	const close = () => {
		open = false;
		onclose();
	};

	const save = async () => {
		if (saving || hasErrors || disabledReason) {
			return;
		}
		const proposedLabels = toLabelInput(rows);
		const draft = draftKey;
		const target = access;
		saving = true;
		try {
			if (target) {
				const { permission, targetID, scope } = target;
				const reason = await checkActionAccess({ targetID, proposedLabels }, permission, scope);
				if (destroyed || !open || targetID !== access?.targetID || draft !== draftKey) return;
				if (reason) {
					denied = { draft, targetID, reason };
					return;
				}
			}
			await onsave(proposedLabels);
		} finally {
			saving = false;
		}
	};
</script>

<Modal bind:open width="medium" onclose={close}>
	{#snippet header()}
		<Heading as="h2" size="large">{title}</Heading>
	{/snippet}

	<BodyShort size="small" spacing>Labels are key-value pairs used to organize resources.</BodyShort>

	<LabelRows bind:rows />

	<GraphErrors {errors} />

	{#snippet footer()}
		<ButtonWithDisabledReason
			variant="primary"
			size="small"
			onclick={save}
			loading={saving}
			disabled={hasErrors}
			reason={disabledReason}
		>
			Save
		</ButtonWithDisabledReason>
		<Button variant="secondary" size="small" type="button" onclick={close}>Cancel</Button>
	{/snippet}
</Modal>
