<script lang="ts">
	import { page } from '$app/state';
	import { adventCalendar } from '#lib/stores/adventCalendar.svelte.js';
	import { holidayMotion } from '#lib/stores/holidayMotion.svelte.js';
	import { XMarkIcon } from '#lib/icons/index.js';
	import { Button, Heading, Modal } from '#lib/shadcn/ui/index.js';
	import { onMount, tick, untrack } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';
	import { adventTips, getAdventCalendar } from './calendar.js';

	let { date }: { date: string } = $props();
	const calendar = $derived(getAdventCalendar(date, page.url.searchParams.get('day')));
	let revealed = $state(false);
	const skipMotion = $derived(prefersReducedMotion.current || holidayMotion.paused);

	onMount(() => adventCalendar.restore());

	function openGift(day: number, trigger: HTMLElement) {
		revealed = false;
		adventCalendar.open(day, calendar.year, trigger);
	}

	async function closeGift() {
		const trigger = adventCalendar.selected?.trigger;
		adventCalendar.selected = null;
		revealed = false;
		await tick();
		if (trigger?.isConnected) trigger.focus();
		else document.querySelector<HTMLElement>('main')?.focus();
	}

	function arrive(node: HTMLElement) {
		const selection = adventCalendar.selected;
		if (!selection || !adventCalendar.isOpen || untrack(() => revealed)) return;
		if (skipMotion) {
			revealed = true;
			return;
		}
		const target = node.getBoundingClientRect();
		const origin = selection.origin;
		const flight = node.animate(
			[
				{
					transform: `translate(${origin.x + origin.width / 2 - target.x - target.width / 2}px, ${origin.y + origin.height / 2 - target.y - target.height / 2}px) scale(${origin.width / target.width})`
				},
				{ transform: 'none' }
			],
			{ duration: 700, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
		);
		let opening: Animation | undefined;
		flight.onfinish = () => {
			const lid = node.querySelector<HTMLElement>('.present-lid');
			if (!lid) throw new Error('Advent gift lid is missing');
			opening = lid.animate(
				[
					{ transform: 'none', opacity: 1 },
					{ transform: 'translate(-15%, -150%) rotate(-18deg)', opacity: 0 }
				],
				{ duration: 500, easing: 'ease-in', fill: 'forwards' }
			);
			opening.onfinish = () => (revealed = true);
		};
		return () => {
			flight.cancel();
			opening?.cancel();
		};
	}

	function floatNote(node: HTMLElement) {
		const selection = adventCalendar.selected;
		if (!selection) return;
		untrack(() => {
			if (document.activeElement === node.closest('.advent-reveal')) {
				node.querySelector<HTMLButtonElement>('.advent-note-close')?.focus();
			}
		});
		if (skipMotion) {
			untrack(() => adventCalendar.markOpened(selection.year, selection.day));
			return;
		}
		const animation = node.animate(
			[
				{ transform: 'translateY(35%) scale(0.8)', opacity: 0 },
				{ transform: getComputedStyle(node).transform, opacity: 1 }
			],
			{ duration: 650, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
		);
		animation.onfinish = () => adventCalendar.markOpened(selection.year, selection.day);
		return () => animation.cancel();
	}
</script>

{#snippet present(day: number)}
	<div class={['present', { 'is-open': revealed && adventCalendar.isOpen }]} aria-hidden="true">
		<div class="present-base"><span class="present-tag">{day}</span></div>
		<div class="present-lid"><span class="present-bow"></span></div>
	</div>
{/snippet}

{#if calendar.today && adventCalendar.ready && (!adventCalendar.hasOpened(calendar.year, calendar.today) || adventCalendar.isOpen)}
	<div class={['advent-launcher', { 'is-opening': adventCalendar.isOpen }]}>
		<Button
			variant="tertiary"
			class="advent-gift-button"
			ariaLabel={`Open advent calendar day ${calendar.today}`}
			aria-haspopup="dialog"
			onclick={(event: MouseEvent & { currentTarget: HTMLButtonElement }) =>
				openGift(calendar.today!, event.currentTarget)}
		>
			{@render present(calendar.today)}
			<span class="gift-caption">A little Nais surprise</span>
		</Button>
	</div>
{/if}

{#if adventCalendar.selected}
	{const selection = $derived(adventCalendar.selected)}
	{const tip = $derived(adventTips[selection.day - 1])}
	<Modal
		bind:open={adventCalendar.isOpen}
		class="advent-reveal"
		backdropClass={skipMotion ? 'advent-backdrop is-static' : 'advent-backdrop'}
		closeButton={false}
		onclose={closeGift}
	>
		{#snippet header()}
			<span class="sr-only">Advent calendar, December {selection.day}</span>
		{/snippet}
		<div class={['reveal-stage', { 'is-revealed': revealed }]}>
			<div class="travelling-gift" {@attach arrive}>
				{@render present(selection.day)}
			</div>
			{#if revealed}
				<article class="advent-note" {@attach floatNote} aria-live="polite">
					<Button
						variant="tertiary"
						size="icon"
						class="advent-note-close"
						ariaLabel="Close advent tip"
						onclick={() => (adventCalendar.isOpen = false)}
					>
						{#snippet icon()}<XMarkIcon aria-hidden="true" />{/snippet}
					</Button>
					<p class="note-date">December {selection.day}</p>
					<Heading as="h2" size="medium">{tip.title}</Heading>
					<p>{tip.text}</p>
					<a href={`https://docs.nais.io${tip.link}`} target="_blank" rel="noreferrer">
						Read the Nais docs<span class="sr-only"> (opens in a new tab)</span>
					</a>
					<Button
						href={calendar.href}
						variant="secondary"
						onclick={() => (adventCalendar.isOpen = false)}
					>
						View the advent calendar
					</Button>
				</article>
			{:else}
				<p class="sr-only" role="status">Unwrapping December {selection.day}…</p>
			{/if}
		</div>
	</Modal>
{/if}

<style>
	.advent-launcher {
		position: fixed;
		right: var(--nais-space-24);
		bottom: var(--nais-space-24);
		z-index: 40;
	}

	.advent-launcher.is-opening {
		visibility: hidden;
	}

	.advent-launcher :global(.advent-gift-button) {
		height: auto;
		padding: var(--nais-space-16);
		color: var(--foreground);
		background: var(--card);
		border-color: var(--border);
		border-radius: var(--radius-lg);
		box-shadow: var(--sh-shadow-lg);
	}

	.advent-launcher :global(.sh-ui-btn__label) {
		flex-direction: column;
		gap: var(--nais-space-12);
	}

	.advent-launcher .present {
		width: var(--nais-space-64);
	}

	.gift-caption {
		font-size: var(--sh-font-size-xs);
	}

	.present {
		position: relative;
		width: 100%;
		aspect-ratio: 1.15;
		filter: drop-shadow(0 var(--nais-space-8) var(--nais-space-12) var(--sh-modal-backdrop));
	}

	.present-base,
	.present-lid {
		position: absolute;
		background:
			linear-gradient(to right, transparent 42%, var(--warning) 42% 58%, transparent 58%),
			var(--destructive);
		border: var(--sh-border-width) solid var(--destructive-border);
		border-radius: var(--radius-sm);
	}

	.present-base {
		inset: 30% 4% 0;
		box-shadow: inset 0 var(--nais-space-8) var(--nais-space-12) var(--sh-modal-backdrop);
	}

	.present-lid {
		inset: 18% 0 auto;
		height: 20%;
		z-index: 1;
	}

	.present-bow::before,
	.present-bow::after {
		content: '';
		position: absolute;
		bottom: 80%;
		width: 30%;
		height: 130%;
		border: var(--nais-space-4) solid var(--warning);
		border-radius: 70% 70% 10% 70%;
	}

	.present-bow::before {
		right: 48%;
		transform: rotate(15deg);
	}

	.present-bow::after {
		left: 48%;
		transform: scaleX(-1) rotate(15deg);
	}

	.present-tag {
		position: absolute;
		right: 12%;
		top: 25%;
		display: grid;
		place-items: center;
		width: 24%;
		aspect-ratio: 1;
		background: var(--card);
		color: var(--foreground);
		border-radius: var(--radius-sm);
		font-size: var(--sh-font-size-xs);
		font-weight: var(--sh-font-weight-bold);
		transform: rotate(12deg);
	}

	:global(.advent-reveal.sh-modal) {
		width: min(30vw, var(--sh-modal-max-width));
		min-width: min(calc(var(--nais-space-64) * 5), calc(100vw - var(--nais-space-32)));
		max-height: calc(100dvh - var(--nais-space-32));
		background: transparent;
		border: none;
		box-shadow: none;
		overflow: visible;
	}

	:global(.advent-reveal .sh-modal__header) {
		position: absolute;
		padding: 0;
		border: none;
	}

	:global(.advent-reveal .sh-modal__body) {
		padding: 0;
	}

	:global(.advent-backdrop) {
		animation: advent-dim 350ms ease-out both;
	}

	:global(.advent-backdrop.is-static) {
		animation: none;
	}

	.reveal-stage {
		position: relative;
		display: grid;
		align-items: center;
		min-height: min(30vw, calc(var(--nais-space-64) * 6));
	}

	.reveal-stage.is-revealed {
		min-height: 0;
	}

	.travelling-gift {
		position: absolute;
		width: 100%;
		pointer-events: none;
	}

	.travelling-gift .present-tag {
		font-size: var(--sh-font-size-title);
	}

	.advent-note {
		position: relative;
		z-index: 2;
		display: grid;
		gap: var(--nais-space-16);
		max-height: calc(100dvh - var(--nais-space-64));
		overflow-y: auto;
		padding: var(--nais-space-32);
		background: var(--card);
		color: var(--foreground);
		border: var(--sh-border-width) solid var(--warning-border);
		border-radius: var(--radius-lg);
		box-shadow: var(--sh-shadow-lg);
	}

	.advent-note p {
		margin: 0;
	}

	.advent-note :global(.advent-note-close) {
		position: absolute;
		top: var(--nais-space-8);
		right: var(--nais-space-8);
		color: var(--foreground);
	}

	.note-date {
		font-size: var(--sh-font-size-sm);
		font-weight: var(--sh-font-weight-semibold);
		color: var(--warning);
	}

	.is-open .present-lid {
		visibility: hidden;
	}

	@keyframes advent-dim {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@media (max-width: 767px) {
		.advent-launcher {
			right: var(--nais-space-12);
			bottom: var(--nais-space-12);
		}

		.gift-caption {
			display: none;
		}

		:global(.advent-reveal.sh-modal) {
			width: calc(100vw - var(--nais-space-32));
		}

		.reveal-stage {
			min-height: calc(var(--nais-space-64) * 4);
		}

		.advent-note {
			padding: var(--nais-space-24);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		:global(.advent-backdrop) {
			animation: none;
		}
	}
</style>
