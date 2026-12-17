<script lang="ts">
	import { isAuthenticated, isUnauthenticated } from '#lib/authentication.js';
	import { localizeLayerChart } from '#lib/chart/util.js';
	import { ArrowCirclepathIcon } from '#lib/icons/index.js';
	import { loginHref } from '#lib/loginReturn.js';
	import {
		loadReconcilerStatus,
		reconcilerStatusOwner,
		reconcilerWarningContext,
		type ReconcilerStatusLoad
	} from '#lib/reconcilerStatus.js';
	import { Alert, BodyShort, Button, Heading, Loader } from '#lib/shadcn/ui/index.js';
	import { appVersionUpdated, checkForUpdate, reloadForUpdate } from '#lib/stores/appVersion.js';
	import ProgressBar from '#lib/ui/ProgressBar.svelte';
	import { afterNavigate, beforeNavigate } from '$app/navigation';
	import { navigating, page, updated } from '$app/state';
	import { graphql, TeamSwitcherSearchStore } from '$houdini';
	import { onMount, setContext, untrack } from 'svelte';
	import Naisdevice, { isNaisdevice } from '../Naisdevice.svelte';
	import type { LayoutProps } from './$types';
	import PageHeader from './PageHeader.svelte';

	let { data, children }: LayoutProps = $props();
	let { UserInfo } = $derived(data);
	const reconcilerPollInterval = 30_000;
	const loginRedirect = $derived(
		!$isAuthenticated || isUnauthenticated($UserInfo.errors) ? loginHref(page.url) : null
	);

	localizeLayerChart();

	$effect(() => {
		if (loginRedirect) window.location.replace(loginRedirect);
	});

	let user = $derived($UserInfo.data?.me?.__typename === 'User' ? $UserInfo.data.me : undefined);
	const statusOwner = $derived(
		!loginRedirect && user?.isAdmin && user.id
			? reconcilerStatusOwner(data.tenantName, user.id)
			: null
	);
	type LayoutStatus = ReconcilerStatusLoad & { load: ReconcilerStatusLoad };
	function adoptStatus(
		owner: string | null,
		load: ReconcilerStatusLoad,
		previous?: LayoutStatus
	): LayoutStatus {
		const incoming =
			owner !== null && load.owner === owner && previous?.load !== load ? load : null;
		const retained = owner !== null && previous?.owner === owner ? previous.confirmed : null;
		const confirmed = incoming?.confirmed ?? null;
		return {
			owner,
			load,
			confirmed:
				retained && (!confirmed || retained.startedAt >= confirmed.startedAt)
					? retained
					: confirmed,
			error: incoming?.error ?? null
		};
	}

	let status = $state.raw(untrack(() => adoptStatus(statusOwner, data.reconcilerStatus)));
	$effect.pre(() => {
		const owner = statusOwner;
		const load = data.reconcilerStatus;
		untrack(() => {
			if (status.owner !== owner || status.load !== load) status = adoptStatus(owner, load, status);
		});
	});

	const reconcilerErrors = $derived(
		status.owner === statusOwner && (status.confirmed?.hasErrors ?? false)
	);
	setContext(reconcilerWarningContext, () => reconcilerErrors);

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

	$effect(() => {
		if (!statusOwner) return;
		let destroyed = false;
		let refreshing = false;
		let interval = setInterval(refresh, reconcilerPollInterval);

		async function refresh(onReturn = false) {
			const started = status;
			const isCurrent = () =>
				!destroyed &&
				statusOwner !== null &&
				started.owner === statusOwner &&
				started.load === data.reconcilerStatus &&
				started === status;
			if (!isCurrent() || document.hidden || refreshing) return;
			if (onReturn) {
				const checkedAt = started.confirmed?.checkedAt;
				if (checkedAt != null && Date.now() - checkedAt < reconcilerPollInterval) return;
				clearInterval(interval);
				interval = setInterval(refresh, reconcilerPollInterval);
			}

			refreshing = true;
			try {
				const confirmed = await loadReconcilerStatus({ isCurrent });
				if (confirmed && isCurrent()) status = { ...started, confirmed, error: null };
			} catch (error) {
				if (!isCurrent()) return;
				console.error('Unable to refresh reconciler status:', error);
				status = {
					...started,
					error: 'Unable to refresh reconciler status. Try refreshing the page.'
				};
			} finally {
				refreshing = false;
			}
		}

		const onVisibilityChange = () => void refresh(true);
		document.addEventListener('visibilitychange', onVisibilityChange);
		return () => {
			destroyed = true;
			clearInterval(interval);
			document.removeEventListener('visibilitychange', onVisibilityChange);
		};
	});

	onMount(() => {
		const refreshCookieInterval = setInterval(
			async () => {
				if (user?.__typename !== 'User') return;
				const refreshCookie = graphql(`
					query RefreshCookie {
						me {
							__typename
						}
					}
				`);
				const unsubscribe = refreshCookie.subscribe(() => {});
				try {
					await refreshCookie.fetch({ policy: 'NoCache' });
				} catch (error) {
					console.error('Unable to refresh the session cookie:', error);
				} finally {
					unsubscribe();
				}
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

{#if loading}
	<ProgressBar />
{/if}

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
		{#if status.owner === statusOwner && status.error}
			<Alert variant="error">{status.error}</Alert>
		{/if}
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

<style>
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
