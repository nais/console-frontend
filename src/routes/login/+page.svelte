<script lang="ts">
	import type { PageProps } from './$types';
	import Login from '../Login.svelte';

	let { data }: PageProps = $props();
</script>

<Login userAgent={data.userAgent} returnTo={data.returnTo} />
