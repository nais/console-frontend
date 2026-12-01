<script lang="ts">
	import { Snowflake } from '#lib/icons/index.js';
	import { holidayMotion } from '#lib/stores/holidayMotion.svelte.js';

	const flakes = Array.from({ length: 18 }, (_, index) => ({
		id: index,
		left: ((index + 0.5) / 18) * 100,
		duration: 14 + (index % 4) * 3,
		delay: -(index % 7) * 3
	}));
</script>

<div class={['holiday-snow', { 'is-paused': holidayMotion.animationsPaused }]} aria-hidden="true">
	{#each flakes as flake (flake.id)}
		<span
			class="flake"
			style:left={`${flake.left}%`}
			style:animation-duration={`${flake.duration}s`}
			style:animation-delay={`${flake.delay}s`}
		>
			<Snowflake size="100%" aria-hidden="true" />
		</span>
	{/each}
</div>

<style>
	.holiday-snow {
		position: fixed;
		inset: 0;
		z-index: 1;
		overflow: hidden;
		pointer-events: none;
		color: var(--info);
	}

	.flake {
		position: absolute;
		top: calc(-1 * var(--nais-space-24));
		width: var(--nais-space-12);
		height: var(--nais-space-12);
		opacity: 0.3;
		animation: holiday-snowfall linear infinite;
	}

	.flake:nth-child(3n) {
		width: var(--nais-space-8);
		height: var(--nais-space-8);
		opacity: 0.22;
	}

	.flake:nth-child(4n) {
		width: var(--nais-space-16);
		height: var(--nais-space-16);
		opacity: 0.35;
	}

	.is-paused {
		visibility: hidden;
	}

	.is-paused .flake {
		animation-play-state: paused;
	}

	@keyframes holiday-snowfall {
		from {
			transform: translate3d(0, 0, 0) rotate(0deg);
		}
		to {
			transform: translate3d(var(--nais-space-24), calc(100vh + var(--nais-space-48)), 0)
				rotate(180deg);
		}
	}

	@media (max-width: 767px) {
		.flake:nth-child(even) {
			display: none;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.holiday-snow {
			display: none;
		}
	}
</style>
