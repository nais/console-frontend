<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { applyAction, enhance } from '$app/forms';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { isPossiblyInModal } from '#lib/ui/PageModal.svelte';
	import Time from '#lib/ui/Time.svelte';
	import { formatImageVersion, imageRefMatches, parseImage } from '#lib/utils/image.js';
	import {
		Alert,
		BodyLong,
		Button,
		ErrorMessage,
		Radio,
		RadioGroup
	} from '#lib/shadcn/ui/index.js';
	import { tick } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const { SetImageVersionData } = $derived(data);
	const application = $derived($SetImageVersionData.data?.team?.environment?.application ?? null);

	const releases = $derived(
		[...(application?.history ?? [])].sort(
			(a, b) => b.deployedAt.getTime() - a.deployedAt.getTime()
		)
	);

	const currentReleaseKey = $derived.by(() => {
		if (!application?.image) {
			return null;
		}

		const currentRelease = releases.find((release) =>
			imageRefMatches(release.image, application.image)
		);

		return currentRelease
			? `${currentRelease.image}|${currentRelease.deployedAt.toISOString()}`
			: null;
	});

	const form = $derived(page.form);

	let selected = $state('');

	let success = $state(false);
	let closeButtonEl: HTMLButtonElement | undefined = $state();

	function imageVersionLabelFor(image: string): string {
		try {
			const parsed = parseImage(image);
			return formatImageVersion(parsed);
		} catch {
			return image;
		}
	}

	const close = async () => {
		await goto(
			consoleBase + `/team/${page.params.team}/${page.params.env}/app/${page.params.app}`,
			{
				replaceState: isPossiblyInModal(),
				invalidateAll: true
			}
		);
	};
</script>

{#if success}
	<div class="wrapper" role="status" aria-live="polite" aria-atomic="true">
		<Alert variant="success" size="small">
			Successfully set image version to <code>{imageVersionLabelFor(selected)}</code>. Restarting
			application to apply the change.
		</Alert>
		<Button variant="tertiary" size="small" onclick={close} bind:ref={closeButtonEl}>Close</Button>
	</div>
{:else}
	<form
		method="POST"
		action="{consoleBase}/team/{page.params.team}/{page.params.env}/app/{page.params.app}/image"
		use:enhance={() => {
			return async ({ result }) => {
				if (result.type === 'redirect') {
					success = true;
					await tick();
					closeButtonEl?.focus();
				} else if (result.type === 'failure') {
					await applyAction(result);
				}
			};
		}}
	>
		<BodyLong>
			Roll <strong>{page.params.app}</strong> in <strong>{page.params.env}</strong> back to a previous
			image version.
		</BodyLong>

		<Alert variant="warning" size="small">
			This only changes the container image. Other changes made to the environment, such as
			environment variables, secrets or configuration, are not affected.
		</Alert>

		{#if releases.length === 0}
			<BodyLong>No releases were found for this application.</BodyLong>
		{:else}
			<RadioGroup legend="Releases" size="small" name="image" bind:value={selected}>
				{#each releases as release (release.image + release.deployedAt.toISOString())}
					{const releaseKey = $derived(`${release.image}|${release.deployedAt.toISOString()}`)}
					{const isCurrent = $derived(releaseKey === currentReleaseKey)}
					<Radio value={release.image}>
						<span class="release-label">
							<code class="release-tag">{imageVersionLabelFor(release.image)}</code>
							{#if isCurrent}<span class="release-current">(current)</span>{/if}
							<span class="release-time">
								deployed <Time time={release.deployedAt} distance nativeTooltip />
							</span>
						</span>
					</Radio>
				{/each}
			</RadioGroup>
		{/if}

		{#if form?.error}
			<ErrorMessage>{form.error}</ErrorMessage>
		{/if}

		<div class="button-row">
			<Button type="submit" size="small" disabled={!selected}>Set image version</Button>
			<Button variant="tertiary" size="small" type="button" onclick={close}>Cancel</Button>
		</div>
	</form>
{/if}

<style>
	.wrapper {
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-8);
		max-width: 500px;
		width: 100%;
		align-items: flex-start;
	}

	form {
		max-width: 600px;
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: var(--nais-space-16);
	}

	.release-label {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--nais-space-8);
	}

	.release-tag {
		font-family: monospace;
	}

	.release-current {
		color: var(--foreground);
	}

	.release-time {
		color: var(--muted-foreground);
		font-size: var(--sh-font-size-sm);
	}

	.button-row {
		display: flex;
		gap: var(--nais-space-8);
		align-items: center;
	}
</style>
