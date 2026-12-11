<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { fragment, graphql, type ReconcilerFragment } from '$houdini';
	import Confirm from '#lib/ui/Confirm.svelte';
	import {
		Accordion,
		AccordionItem,
		Alert,
		Button,
		Heading,
		Switch,
		TextField
	} from '#lib/shadcn/ui/index.js';
	import { InformationSquareFillIcon } from '#lib/icons/index.js';
	import { untrack } from 'svelte';

	interface Props {
		reconciler: ReconcilerFragment;
	}

	let { reconciler }: Props = $props();

	let confirm = $state(false);
	let errors: string[] = $state.raw([]);
	let configErrors: string[] = $state.raw([]);
	let reconcileLoading = $state(false);
	let configLoading = $state(false);

	let r = $derived(
		fragment(
			reconciler,
			graphql(`
				fragment ReconcilerFragment on Reconciler {
					id
					configured
					description
					displayName
					enabled
					name
					config {
						configured
						description
						displayName
						key
						value
						secret
					}
					errors {
						pageInfo {
							totalCount
						}
					}
				}
			`)
		)
	);

	const enableReconciler = graphql(`
		mutation EnableReconciler($name: String!) {
			enableReconciler(input: { name: $name }) {
				enabled
			}
		}
	`);

	const disableReconciler = graphql(`
		mutation DisableReconciler($name: String!) {
			disableReconciler(input: { name: $name }) {
				enabled
			}
		}
	`);

	const toggle = async () => {
		errors = [];
		reconcileLoading = true;
		try {
			const resp = $r.enabled
				? await disableReconciler.mutate({ name: $r.name })
				: await enableReconciler.mutate({ name: $r.name });

			if (resp.errors) {
				errors = resp.errors.filter((e) => e.message != 'unable to resolve').map((e) => e.message);
			}
		} catch (error) {
			errors = [error instanceof Error ? error.message : 'Failed to update reconciler state'];
		} finally {
			reconcileLoading = false;
		}
	};

	// We do not submit secrets with no value
	let config: { key: string; value: string; secret: boolean }[] = $state([]);

	$effect(() => {
		untrack(() => {
			if (config.length > 0) {
				return;
			}

			config = $r.config.map((c) => {
				return { key: c.key, value: c.value || '', secret: c.secret };
			});
		});
	});

	const saveConfigMutation = graphql(`
		mutation SaveReconcilerConfig($name: String!, $config: [ReconcilerConfigInput!]!) {
			configureReconciler(input: { name: $name, config: $config }) {
				configured
			}
		}
	`);

	const saveConfig = async () => {
		configErrors = [];
		configLoading = true;

		const resp = await saveConfigMutation.mutate({
			name: $r.name,
			config: config
				.filter((c) => {
					return !c.secret || !!c.value;
				})
				.map((c) => ({ key: c.key, value: c.value }))
		});

		configLoading = false;
		if (resp.errors) {
			errors = resp.errors.filter((e) => e.message != 'unable to resolve').map((e) => e.message);
		}
	};
</script>

<!-- <Card style="margin-bottom:1rem;"> -->
<div class="card">
	<Heading as="h2">{$r.displayName}</Heading>
	{#if $r.errors.pageInfo.totalCount}
		<span class="reconciler-error">
			Reconciler has {$r.errors.pageInfo.totalCount} errors. Please consult the
			<a href="{consoleBase}/admin/reconcilerLogs/{$r.id}">logs</a> 🙏
		</span>
	{/if}
	<p>{$r.description}</p>

	{#each errors as error (error)}
		<Alert variant="error">{error}</Alert>
	{/each}

	<Switch
		checked={$r.enabled}
		loading={reconcileLoading}
		disabled={reconcileLoading}
		onclick={(e: MouseEvent) => {
			e.preventDefault();
			confirm = true;
		}}
	>
		Synchronize {$r.displayName}
	</Switch>
	{#if $r.config.length > 0 && config.length > 0}
		<Accordion>
			<AccordionItem heading="Configuration">
				<form
					onsubmit={(e: SubmitEvent) => {
						e.preventDefault();
						saveConfig();
					}}
				>
					{#each configErrors as error (error)}
						<Alert variant="error">{error}</Alert>
					{/each}

					{#each $r.config as c, i (c.key)}
						<TextField bind:value={config[i].value} style="width:400px">
							{#snippet label()}
								{c.displayName}
							{/snippet}
							{#snippet description()}
								{c.description}
								{#if c.secret && c.configured}
									<br />
									<InformationSquareFillIcon /> This value is already configured. It is hidden because
									it is secret.
								{/if}
							{/snippet}
						</TextField>
					{/each}
					<Button type="submit" loading={configLoading} disabled={configLoading}>Save</Button>
				</form>
			</AccordionItem>
		</Accordion>
	{/if}
	<!-- </Card> -->
</div>
<Confirm bind:open={confirm} onconfirm={toggle}>
	{#snippet header()}
		Confirmation required
	{/snippet}
	This will <b>{$r.enabled ? 'disable' : 'enable'}</b> synchronization of <i>{$r.displayName}</i><br
	/>
	Are you sure?
</Confirm>

<style>
	.reconciler-error {
		color: var(--destructive);
	}
	.card {
		margin-bottom: var(--nais-space-16);
		background-color: var(--background-subtle);
		border-radius: var(--nais-radius-12);
		align-items: stretch;
		border: 1px solid var(--border-strong);
		padding: var(--nais-space-20);
	}
</style>
