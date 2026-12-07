<script lang="ts">
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import Login from '../Login.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let mounted = $state(false);
	const url = $derived(
		new URL((data.loginPath ?? '/') + (mounted ? page.url.hash : ''), page.url.origin)
	);

	onMount(() => {
		mounted = true;
	});
</script>

<Login {url} userAgent={data.userAgent} />
