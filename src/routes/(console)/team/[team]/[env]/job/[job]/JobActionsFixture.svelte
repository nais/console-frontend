<script lang="ts">
	import { createHeaderActionsContext } from '#lib/ui/headerActionsContext.svelte.js';
	import JobActions from './JobActions.svelte';

	const actions = createHeaderActionsContext();
</script>

{@render actions.snippet?.()}
<JobActions viewerIsMember job={{ deletionStartedAt: null, ' $fragments': { Manifest: {} } }} />
