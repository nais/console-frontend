<script lang="ts">
	import { Alert } from '#lib/shadcn/ui/index.js';

	let {
		activityLogHref,
		scope = 'your environments'
	}: { activityLogHref: string; scope?: string } = $props();
</script>

<Alert variant="info" style="margin-bottom: var(--nais-space-16);">
	<strong>Deployment history is deprecated</strong><br />
	You can still view legacy deployments here. Use the <a href={activityLogHref}>Activity Log</a>
	to see what changed in {scope}, including deployments made with
	<code>nais/deploy@v3</code> or <code>nais apply</code>.
</Alert>
