<script lang="ts">
	import { base as consoleBase } from '$app/paths';
	import { LeaveIcon, MoonIcon, Pause, PlayIcon, SunIcon } from '#lib/icons/index.js';
	import { themeSwitch } from '#lib/stores/theme.svelte.js';
	import { holidayMotion } from '#lib/stores/holidayMotion.svelte.js';
	import { holidayTheme } from '#lib/stores/holidayTheme.svelte.js';
	import {
		ActionMenu,
		ActionMenuCheckboxItem,
		ActionMenuDivider,
		ActionMenuItem,
		ActionMenuRadioGroup,
		ActionMenuRadioItem,
		Alert
	} from '#lib/shadcn/ui/index.js';
	import type { Snippet } from 'svelte';

	let {
		trigger,
		holidaySeason = false,
		holidayThemeEnabled = true
	}: {
		trigger: Snippet<[Record<string, unknown>]>;
		holidaySeason?: boolean;
		holidayThemeEnabled?: boolean;
	} = $props();

	let open = $state(false);
	let saving = $state(false);
	let saveError = $state('');

	async function changeTheme(next: 'light' | 'dark') {
		if (saving || next === themeSwitch.theme) return;
		saveError = '';
		saving = true;
		try {
			await themeSwitch.setTheme(next);
		} catch (error) {
			console.error('Unable to save color theme:', error);
			saveError = 'Color theme could not be saved. Please try again.';
			open = true;
		} finally {
			saving = false;
		}
	}
</script>

<ActionMenu bind:open {trigger}>
	<ActionMenuRadioGroup value={themeSwitch.theme} label="Color theme">
		<ActionMenuRadioItem value="light" disabled={saving} onselect={changeTheme}>
			<span class="setting-option"><SunIcon aria-hidden="true" /><span>Light</span></span>
		</ActionMenuRadioItem>
		<ActionMenuRadioItem value="dark" disabled={saving} onselect={changeTheme}>
			<span class="setting-option"><MoonIcon aria-hidden="true" /><span>Dark</span></span>
		</ActionMenuRadioItem>
	</ActionMenuRadioGroup>
	{#if saveError}
		<Alert variant="error" size="small">{saveError}</Alert>
	{/if}
	{#if holidaySeason}
		<ActionMenuDivider />
		<ActionMenuCheckboxItem
			bind:checked={() => holidayThemeEnabled, (enabled) => holidayTheme.setEnabled(enabled)}
		>
			Christmas theme
		</ActionMenuCheckboxItem>
		{#if holidayTheme.error}
			<Alert variant="error" size="small">{holidayTheme.error}</Alert>
		{/if}
		{#if holidayThemeEnabled}
			<ActionMenuItem
				icon={holidayMotion.paused ? PlayIcon : Pause}
				onselect={() => holidayMotion.toggle()}
			>
				{holidayMotion.paused ? 'Resume holiday animations' : 'Pause holiday animations'}
			</ActionMenuItem>
		{/if}
	{/if}
	<ActionMenuDivider />
	<ActionMenuItem href="{consoleBase}/oauth2/logout" icon={LeaveIcon} data-sveltekit-reload>
		Log out
	</ActionMenuItem>
</ActionMenu>

<style>
	.setting-option {
		display: inline-flex;
		align-items: center;
		gap: var(--nais-space-8);
	}
</style>
