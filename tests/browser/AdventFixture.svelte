<script lang="ts">
	import { type ComponentProps } from 'svelte';
	import AdventCalendar from '../../src/lib/domain/advent/AdventCalendar.svelte';
	import CalendarPage from '../../src/routes/advent/+page.svelte';
	import { Theme } from '../../src/lib/shadcn/ui/index.js';
	import { holidayMotion } from '../../src/lib/stores/holidayMotion.svelte.js';

	const params = new URLSearchParams(location.search);
	const theme = params.has('dark') ? 'dark' : 'light';
	const date = params.get('date') ?? '2026-12-12';
	const data = { adventDate: date } as ComponentProps<typeof CalendarPage>['data'];
	holidayMotion.paused = params.has('paused');
</script>

<Theme {theme}>
	<main tabindex="-1">
		<CalendarPage {data} params={{}} />
	</main>
	<AdventCalendar {date} />
</Theme>

<style>
	main {
		padding: var(--nais-space-24);
		min-height: 100vh;
		background: var(--background);
		color: var(--foreground);
	}
</style>
