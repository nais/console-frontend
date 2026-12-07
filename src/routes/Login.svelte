<script lang="ts">
	import { page } from '$app/state';
	import { Alert, Button, CopyButton, Heading, TextField } from '#lib/shadcn/ui/index.js';
	import { CheckmarkCircleIcon } from '#lib/icons/index.js';
	import HolidayLights from '#lib/ui/HolidayLights.svelte';
	import HolidaySnow from '#lib/ui/HolidaySnow.svelte';
	import { holidayMotion } from '#lib/stores/holidayMotion.svelte.js';
	import { holidayPreview } from '#lib/stores/holidayPreview.svelte.js';
	import { holidayTheme } from '#lib/stores/holidayTheme.svelte.js';
	import { onMount } from 'svelte';
	import Logo from '../Logo.svelte';
	import { isNaisdevice } from './Naisdevice.svelte';

	let { userAgent, returnTo }: { userAgent: string; returnTo: string } = $props();
	let mounted = $state(false);
	const target = $derived(new URL(returnTo, page.url.origin));
	const error = $derived(page.url.searchParams.get('error') ?? target.searchParams.get('error'));
	const naisdevice = $derived(isNaisdevice() || isNaisdevice(target));
	const redirectPath = $derived(
		encodeURIComponent(returnTo + (mounted && !target.hash ? page.url.hash : ''))
	);
	const holidaySeason = $derived(holidayPreview.isActive(page.data.holidaySeason));
	const holidayThemeEnabled = $derived(holidayTheme.isEnabled(page.data.holidayThemeDisabled));
	const showHolidayTheme = $derived(holidaySeason && holidayThemeEnabled);

	let chromiumBasedOnMac: boolean = $derived(
		userAgent.indexOf('Chrome/') > 0 && userAgent.indexOf('Mac') > -1
	);

	onMount(() => {
		mounted = true;
	});
</script>

<svelte:head>
	<title>Log in - Nais Console</title>
	<style>
		body {
			background: var(--card);
			background: linear-gradient(135deg, var(--card) 0%, var(--active-color) 100%);
		}
	</style>
</svelte:head>

{#if showHolidayTheme}
	<HolidaySnow />
	<HolidayLights />
{/if}

<div class="wrapper">
	<div class="login">
		{#if naisdevice}
			<div class="naisdevice-banner">
				<CheckmarkCircleIcon />
				<span>Naisdevice successfully connected.</span>
			</div>
		{/if}

		<Heading as="h1" size="large" spacing>
			<Logo height=".8em" holiday={showHolidayTheme} />
			Nais Console
		</Heading>
		{#if error}
			<Alert variant="error">
				{#if error == 'unknown-user'}
					Error during login: Unknown user.<br />
					Please contact the system administrator.
				{:else}
					<!-- "unable-to-create-session", "invalid-state", and "unauthenticated" are known. -->
					Error during login, please try again.
				{/if}
			</Alert>
		{/if}

		<p>Welcome to Nais Console. Please log in with your Google Workspace account to continue.</p>

		<Button
			as="a"
			href="/oauth2/login?redirect_uri={redirectPath}"
			variant="primary"
			data-sveltekit-reload
		>
			Log in to Nais Console
		</Button>

		{#if holidaySeason}
			<div class="holiday-motion-control">
				<Button
					variant="tertiary"
					size="xsmall"
					onclick={() => holidayTheme.setEnabled(!holidayThemeEnabled)}
				>
					{holidayThemeEnabled ? 'Disable Christmas theme' : 'Enable Christmas theme'}
				</Button>
				{#if holidayThemeEnabled}
					<Button variant="tertiary" size="xsmall" onclick={() => holidayMotion.toggle()}>
						{holidayMotion.paused ? 'Resume holiday animations' : 'Pause holiday animations'}
					</Button>
				{/if}
			</div>
			{#if holidayTheme.error}
				<Alert variant="error" size="small">{holidayTheme.error}</Alert>
			{/if}
		{/if}

		{#if naisdevice && chromiumBasedOnMac}
			<p class="help">
				If anything Chrome-related tried to open a page before logging into naisdevice, your browser
				will not notice that naisdevice is now connected until you have deleted the open sockets.
				You can do this by navigating to:
			</p>
			<div class="line">
				<TextField
					label="Chromium net-internals url"
					hideLabel={true}
					type="text"
					readonly
					value="chrome://net-internals#sockets"
				/>
				<CopyButton
					variant="action"
					text="Copy URL"
					activeText="URL copied"
					copyText="chrome://net-internals#sockets"
				/>
			</div>
			<p class="note">This works in Brave, Edge, and other Chromium-based browsers too.</p>
		{/if}
	</div>
</div>

<style>
	.wrapper {
		display: flex;
		align-items: center;
		justify-content: center;
		height: calc(100vh - var(--nais-space-16));
	}

	.login {
		text-align: center;
		max-width: 800px;
	}

	.holiday-motion-control {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--nais-space-8);
		margin-top: var(--nais-space-16);
	}

	.naisdevice-banner {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--nais-space-12);
		padding: var(--nais-space-20) var(--nais-space-32);
		background: var(--success-muted);
		color: var(--success);
		border-radius: var(--nais-radius-8);
		margin-bottom: var(--nais-space-32);
		font-size: var(--sh-font-size-xl);
		font-weight: 700;
		box-shadow: none;
	}

	.naisdevice-banner :global(svg) {
		width: 28px;
		height: 28px;
		flex-shrink: 0;
	}

	.naisdevice-banner span {
		flex: 1;
	}

	.help {
		color: var(--muted-foreground);
		margin-top: var(--nais-space-64);
		text-align: left;
	}

	.line {
		display: flex;
		align-items: center;
		gap: var(--nais-space-8);

		:global(> *:first-child) {
			flex-grow: 1;
		}
	}

	.note {
		margin-top: var(--nais-space-8);
		margin-bottom: 0;
		font-size: var(--sh-font-size-base);
		color: var(--muted-foreground);
		text-align: left;
	}
</style>
