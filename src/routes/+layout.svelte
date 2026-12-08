<script lang="ts">
	import { browser } from '$app/env';
	import { afterNavigate } from '$app/navigation';
	import { Page, Theme } from '#lib/shadcn/ui/index.js';
	import '#lib/font.css';
	import { holidayMotion } from '#lib/stores/holidayMotion.svelte.js';
	import { holidayPreview } from '#lib/stores/holidayPreview.svelte.js';
	import { themeSwitch } from '#lib/stores/theme.svelte.js';
	import { onMount } from 'svelte';
	import '../styles/app.css';
	import '../styles/colors.css';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	onMount(() => holidayMotion.restore());
	afterNavigate(({ to }) => holidayPreview.sync(to?.url.searchParams.get('holiday') ?? null));

	$effect(() => {
		themeSwitch.theme = data.theme;
	});

	$effect(() => {
		if (browser) {
			document.documentElement.dataset.theme = themeSwitch.theme;
			document.documentElement.classList.toggle('dark', themeSwitch.theme === 'dark');
		}
	});
</script>

<Theme theme={browser ? themeSwitch.theme : data.theme}>
	<Page contentBlockPadding="none">
		<div class="full-wrapper">
			{@render children?.()}
		</div>
	</Page>
</Theme>

<style>
	:global(.page) {
		margin: 0 auto 0 auto;
		width: 100%;
		max-width: var(--page-max-width);
	}

	.full-wrapper {
		min-height: 100vh;
		background-color: var(--background);
		color: var(--foreground);
	}
</style>
