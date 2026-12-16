<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import ConsoleLayout from '../../src/routes/(console)/+layout.svelte';
	import AdminLayout from '../../src/routes/(console)/admin/+layout.svelte';

	let { data }: { data: ComponentProps<typeof ConsoleLayout>['data'] } = $props();
</script>

<ConsoleLayout {data} params={{}}>
	<AdminLayout {data} params={{}}>
		<div>Page content</div>
	</AdminLayout>
</ConsoleLayout>
