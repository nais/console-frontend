<script lang="ts">
	import { holidayMotion } from '#lib/stores/holidayMotion.svelte.js';

	const bulbs = Array.from({ length: 24 }, (_, index) => index);
</script>

<div class={['holiday-lights', { 'is-paused': holidayMotion.animationsPaused }]} aria-hidden="true">
	{#each bulbs as bulb (bulb)}
		<span class="bulb" style:animation-delay={`${-bulb * 0.35}s`}></span>
	{/each}
</div>

<style>
	.holiday-lights {
		display: grid;
		grid-template-columns: repeat(24, minmax(0, 1fr));
		height: var(--nais-space-16);
		overflow-x: clip;
		border-top: var(--sh-border-width) solid var(--border-strong);
		pointer-events: none;
	}

	.bulb {
		position: relative;
		justify-self: center;
		width: var(--nais-space-6);
		height: var(--nais-space-10);
		margin-top: var(--nais-space-2);
		border-radius: var(--radius-full);
		color: var(--destructive);
		background: currentColor;
		box-shadow:
			0 0 var(--nais-space-8) var(--nais-space-2) color-mix(in srgb, currentColor 55%, transparent),
			0 var(--nais-space-4) var(--nais-space-12) var(--nais-space-2)
				color-mix(in srgb, currentColor 20%, transparent);
		animation: holiday-twinkle 4.5s ease-in-out infinite;
	}

	.bulb::before {
		content: '';
		position: absolute;
		top: calc(-1 * var(--nais-space-2));
		left: 25%;
		width: 50%;
		height: var(--nais-space-4);
		border-radius: var(--nais-radius-4) var(--nais-radius-4) 0 0;
		background: var(--muted-foreground);
	}

	.bulb::after {
		content: '';
		position: absolute;
		top: var(--nais-space-6);
		left: 50%;
		width: var(--nais-space-32);
		height: var(--nais-space-20);
		border-radius: var(--radius-full);
		background: radial-gradient(
			ellipse at top,
			color-mix(in srgb, currentColor 20%, transparent),
			transparent 70%
		);
		transform: translateX(-50%);
	}

	.is-paused .bulb {
		animation-play-state: paused;
	}

	.bulb:nth-child(4n + 2) {
		color: var(--warning);
	}

	.bulb:nth-child(4n + 3) {
		color: var(--success);
	}

	.bulb:nth-child(4n) {
		color: var(--info);
	}

	@keyframes holiday-twinkle {
		0%,
		100% {
			opacity: 0.78;
			filter: brightness(0.9);
		}
		50% {
			opacity: 1;
			filter: brightness(1.2);
		}
	}

	@media (max-width: 767px) {
		.holiday-lights {
			grid-template-columns: repeat(12, minmax(0, 1fr));
		}

		.bulb:nth-child(n + 13) {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.bulb {
			animation: none;
		}
	}
</style>
