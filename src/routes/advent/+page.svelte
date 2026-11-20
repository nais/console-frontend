<script lang="ts">
	import { page } from '$app/state';
	import { adventTips, getAdventCalendar } from '#lib/domain/advent/calendar.js';
	import { CheckmarkIcon, PackageIcon, PadlockLockedIcon } from '#lib/icons/index.js';
	import { Button, Heading } from '#lib/shadcn/ui/index.js';
	import { adventCalendar } from '#lib/stores/adventCalendar.svelte.js';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const calendar = $derived(getAdventCalendar(data.adventDate, page.url.searchParams.get('day')));
	const uid = $props.id();
</script>

<section class="advent-calendar" aria-labelledby="{uid}-heading">
	<div class="calendar-intro">
		<Heading as="h1" size="large">Advent calendar</Heading>
		<Heading as="h2" size="large" id="{uid}-heading">A little more Nais every day</Heading>
		<p>
			24 small gifts of platform knowledge. Open today’s tip or revisit an earlier day. New gifts
			unlock December 1–24.
		</p>
		<p>
			Inspired by the <a href="https://nais.io/blog/posts/adventskalender-2024/">
				2024 Nais advent calendar
			</a>, with English tips updated for the current Nais docs.
		</p>
		{#if !calendar.unlockedDays}
			<p>The first gift opens on December 1. See you then!</p>
		{:else if calendar.previewDay}
			<p>Previewing December {calendar.previewDay}.</p>
		{/if}
	</div>
	<div class="calendar-grid">
		{#each adventTips as tip, index (tip.title)}
			{const day = index + 1}
			{const unlocked = $derived(day <= calendar.unlockedDays)}
			{const opened = $derived(adventCalendar.hasOpened(calendar.year, day))}
			<Button
				class="advent-door"
				variant={day === calendar.today ? 'primary' : 'secondary'}
				disabled={!unlocked}
				ariaLabel={unlocked ? `Open December ${day}: ${tip.title}` : `December ${day}, locked`}
				aria-haspopup="dialog"
				onclick={(event: MouseEvent & { currentTarget: HTMLButtonElement }) => {
					if (unlocked) adventCalendar.open(day, calendar.year, event.currentTarget);
				}}
			>
				<span class="door-number">{day}</span>
				{#if !unlocked}
					<PadlockLockedIcon aria-hidden="true" />
				{:else if opened}
					<CheckmarkIcon aria-hidden="true" />
				{:else}
					<PackageIcon aria-hidden="true" />
				{/if}
				<span class="door-caption"
					>{opened ? 'Open again' : unlocked ? 'Unwrap' : 'Coming soon'}</span
				>
			</Button>
		{/each}
	</div>
</section>

<style>
	.advent-calendar {
		display: grid;
		gap: var(--nais-space-32);
	}

	.calendar-intro {
		display: grid;
		gap: var(--nais-space-12);
		max-width: var(--sh-modal-max-width);
	}

	.calendar-intro p {
		margin: 0;
	}

	.calendar-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, calc(var(--nais-space-64) * 2)), 1fr));
		gap: var(--nais-space-16);
	}

	.calendar-grid :global(.advent-door) {
		height: auto;
		min-height: calc(var(--nais-space-64) * 2);
		padding: var(--nais-space-20);
		white-space: normal;
	}

	.calendar-grid :global(.sh-ui-btn__label) {
		flex-direction: column;
		gap: var(--nais-space-12);
	}

	.door-number {
		font-size: var(--sh-font-size-title);
		font-weight: var(--sh-font-weight-bold);
	}

	.door-caption {
		font-size: var(--sh-font-size-sm);
	}
</style>
