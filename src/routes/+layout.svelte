<script lang="ts">
	import { browser } from '$app/env';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { navigating, page, updated } from '$app/state';
	import { graphql, TeamSwitcherSearchStore } from '$houdini';
	import { isAuthenticated } from '#lib/authentication.js';
	import { localizeLayerChart } from '#lib/chart/util.js';
	import '#lib/font.css';
	import { themeSwitch } from '#lib/stores/theme.svelte.js';
	import { appVersionUpdated, checkForUpdate, reloadForUpdate } from '#lib/stores/appVersion.js';
	import { holidayMotion } from '#lib/stores/holidayMotion.svelte.js';
	import { holidayPreview } from '#lib/stores/holidayPreview.svelte.js';
	import { hasReconcilerErrors, loadRemainingReconcilerPages } from '#lib/reconcilerStatus.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import ProgressBar from '#lib/ui/ProgressBar.svelte';
	import { Alert, BodyShort, Button, Heading, Loader, Page, Theme } from '#lib/shadcn/ui/index.js';
	import { ArrowCirclepathIcon } from '#lib/icons/index.js';
	import { onMount } from 'svelte';
	import '../styles/app.css';
	import '../styles/colors.css';
	import type { LayoutProps } from './$types';
	import Naisdevice, { isNaisdevice } from './Naisdevice.svelte';
	import PageHeader from './PageHeader.svelte';

	let { data, children }: LayoutProps = $props();
	let { UserInfo, AdminReconcilerStatus } = $derived(data);
	let reconcilerRefreshResult = $state.raw<{
		load: LayoutProps['data'];
		error: string | null;
	} | null>(null);
	let reconcilerStatusError = $derived(
		reconcilerRefreshResult?.load === data
			? reconcilerRefreshResult.error
			: data.reconcilerStatusError
	);

	localizeLayerChart();

	onMount(() => holidayMotion.restore());

	onMount(() =>
		isAuthenticated.subscribe((authenticated) => {
			if (!authenticated && data.hasSession) window.location.reload();
		})
	);

	$effect(() => {
		themeSwitch.theme = data.theme;
	});

	$effect(() => {
		if (browser) {
			document.documentElement.dataset.theme = themeSwitch.theme;
			document.documentElement.classList.toggle('dark', themeSwitch.theme === 'dark');
		}
	});

	let user = $derived($UserInfo.data?.me?.__typename === 'User' ? $UserInfo.data.me : undefined);
	let reconcilerErrors = $derived(hasReconcilerErrors($AdminReconcilerStatus?.data));

	async function searchTeams(query: string, after?: string | null) {
		const store = new TeamSwitcherSearchStore();
		const result = await store.fetch({ variables: { query, after } });
		if (result.errors?.length) {
			throw new Error(result.errors.map(({ message }) => message).join('; '));
		}
		if (!result.data) {
			throw new Error('Team search returned no data');
		}
		return {
			teams: result.data.search.nodes.filter((node) => node.__typename === 'Team'),
			...result.data.search.pageInfo
		};
	}

	onMount(() => {
		if (!AdminReconcilerStatus) return;
		let refreshing = false;
		const interval = setInterval(async () => {
			const load = data;
			const store = load.AdminReconcilerStatus;
			if (!user?.isAdmin || !store || refreshing) return;
			refreshing = true;
			try {
				await store.fetch({ policy: 'NetworkOnly' });
				if (data !== load) return;
				await loadRemainingReconcilerPages(store);
				if (data !== load) return;
				reconcilerRefreshResult = { load, error: null };
			} catch (error) {
				if (data !== load) return;
				console.error('Unable to refresh reconciler status:', error);
				reconcilerRefreshResult = {
					load,
					error: 'Unable to refresh reconciler status. Try refreshing the page.'
				};
			} finally {
				refreshing = false;
			}
		}, 30_000);
		return () => clearInterval(interval);
	});

	const refreshCookie = graphql(`
		query RefreshCookie {
			me {
				__typename
			}
		}
	`);

	onMount(() => {
		const refreshCookieInterval = setInterval(
			async () => {
				if (user?.__typename !== 'User') return;
				refreshCookie.fetch({ policy: 'NoCache' });
			},
			1000 * 60 * 10
		);

		return () => {
			clearInterval(refreshCookieInterval);
		};
	});

	let loading = $state(false);
	let updateDismissed = $state(false);

	beforeNavigate((navigation) => {
		if (navigation.from?.url.hostname === navigation.to?.url.hostname) {
			loading = true;
		}
	});

	afterNavigate(({ to }) => {
		if (page.error?.authRequired && to?.url) {
			window.location.replace(to.url);
			return;
		}
		holidayPreview.sync(page.url.searchParams.get('holiday'));
		loading = false;
		void checkForUpdate().then((hasUpdate) => {
			if (hasUpdate && page.status >= 400 && to?.url.href === page.url.href) {
				reloadForUpdate(to.url);
			}
		});
	});

	const title = $derived.by(() => {
		const parts = [];
		if (page.data.meta.breadcrumbs && page.data.meta.breadcrumbs.length > 0) {
			parts.push(...page.data.meta.breadcrumbs.map((b) => b.label));
		}
		if (page.data.meta.title) {
			parts.unshift(page.data.meta.title);
		}
		return parts.join(' - ') + ' - Nais Console';
	});
</script>

<svelte:head>
	<title>
		{title}
	</title>
</svelte:head>

<Theme theme={browser ? themeSwitch.theme : data.theme}>
	<Page contentBlockPadding="none">
		<div class="full-wrapper">
			{#if loading}
				<ProgressBar />
			{/if}

			{#if !data.hasSession}
				{@render children?.()}
			{:else}
				<PageHeader
					{user}
					{reconcilerErrors}
					features={$UserInfo.data?.features}
					loadMoreTeams={() => UserInfo.loadNextPage()}
					teamsFetching={$UserInfo.fetching}
					teamErrors={$UserInfo.errors}
					{searchTeams}
				>
					<div role="status" aria-live="polite">
						{#if (updated.current || $appVersionUpdated) && !updateDismissed && !isNaisdevice()}
							<div class="update-status">
								<Alert
									variant="info"
									size="small"
									contentMaxWidth={false}
									closeButton
									closeButtonIconText="Dismiss update notification"
									onclose={() => (updateDismissed = true)}
								>
									<div class="update-notice">
										<span>New version available</span>
										<Button
											variant="secondary"
											size="small"
											disabled={!!navigating.to}
											onclick={() => window.location.reload()}
										>
											{#snippet icon()}<ArrowCirclepathIcon aria-hidden="true" />{/snippet}
											Update
										</Button>
									</div>
								</Alert>
							</div>
						{/if}
					</div>

					{#if user?.isAdmin}
						{#if reconcilerStatusError}
							<Alert variant="error">{reconcilerStatusError}</Alert>
						{/if}
						<GraphErrors errors={$AdminReconcilerStatus?.errors} />
					{/if}

					<svelte:boundary onerror={(e) => console.error('Page render error:', e)}>
						{#if navigating.to?.url.pathname.startsWith('/vulnerabilities') && !page.url.pathname.startsWith('/vulnerabilities')}
							<div role="status" aria-label="Loading vulnerabilities"><Loader size="medium" /></div>
						{/if}
						{@render children?.()}

						{#snippet failed(error, reset)}
							{void error}
							<div class="boundary-error">
								<Alert variant="error">
									<Heading size="xsmall" as="h2">Something went wrong</Heading>
									<BodyShort>An unexpected error occurred while rendering the page.</BodyShort>
									<Button variant="secondary" size="small" onclick={reset}>Try again</Button>
								</Alert>
							</div>
						{/snippet}
					</svelte:boundary>

					<Naisdevice />
				</PageHeader>
			{/if}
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

	.update-status {
		position: fixed;
		bottom: var(--nais-space-8);
		right: var(--nais-space-8);
		max-width: calc(100% - var(--nais-space-16));
		z-index: 1000;
	}

	.update-notice {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: var(--nais-space-12);
	}

	.boundary-error {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: var(--nais-space-24);
	}
</style>
