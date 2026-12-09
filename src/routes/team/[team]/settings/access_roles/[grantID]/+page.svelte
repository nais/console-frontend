<script lang="ts">
	import { PencilIcon } from '#lib/icons/index.js';
	import { BodyShort, Button, Heading } from '#lib/shadcn/ui/index.js';
	import Time from '#lib/ui/Time.svelte';
	import Highlight from 'svelte-highlight/Highlight.svelte';
	import cel from 'svelte-highlight/languages/cel';
	import '../../../../../../styles/highlight.css';
	import { assignmentSourceLabels } from '../grantAssignmentSource';
	import { grantAudienceLabel } from '../grantAudience';
	import { grantPath } from '../teamGrant';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const { grant, role, recipient, status, canEdit } = $derived(data);
	const audienceLabel = $derived(grantAudienceLabel(grant.audience));
	const uid = $props.id();
</script>

{#if canEdit}
	<div class="detail-actions">
		<Button as="a" href={`${grantPath(data.teamSlug, grant.id)}/edit`} icon={PencilIcon}>
			Edit assignment
		</Button>
	</div>
{/if}

<section aria-labelledby={`${uid}-assignment`}>
	<Heading as="h2" size="small" id={`${uid}-assignment`} spacing>Assignment</Heading>
	<dl class="settings-list">
		<dt>Assigned to</dt>
		<dd>
			{#if recipient?.__typename === 'User'}
				{recipient.name}<br />{recipient.email}
			{:else if recipient?.__typename === 'ServiceAccount'}
				{recipient.name} (service account)
			{:else if audienceLabel}
				{audienceLabel}
			{:else if grant.repositoryName}
				{grant.repositoryName} (repository)
			{:else}
				Assignment target unavailable
			{/if}
		</dd>
		<dt>Role</dt>
		<dd>{role?.name ?? 'Role unavailable'}</dd>
		<dt>Assignment source</dt>
		<dd>{assignmentSourceLabels[grant.assignmentSource]}</dd>
		<dt>Status</dt>
		<dd>{status}</dd>
		<dt>Condition</dt>
		<dd>
			{#if grant.condition}
				<div class="condition-code">
					<Highlight language={cel} code={grant.condition} wrap />
				</div>
			{:else}
				No condition
			{/if}
		</dd>
		<dt>Expiry</dt>
		<dd>
			{#if grant.expiresAt}
				<Time time={grant.expiresAt} dateFormat="d MMM yyyy, HH:mm:ss XXX" />
			{:else}
				Never expires
			{/if}
		</dd>
		<dt>Created</dt>
		<dd><Time time={grant.createdAt} dateFormat="d MMM yyyy, HH:mm:ss XXX" /></dd>
		{#if grant.revokedAt}
			<dt>Removed</dt>
			<dd><Time time={grant.revokedAt} dateFormat="d MMM yyyy, HH:mm:ss XXX" /></dd>
		{/if}
		{#if grant.revokeReason}
			<dt>Removal reason</dt>
			<dd>{grant.revokeReason}</dd>
		{/if}
	</dl>
	{#if grant.managed}
		<BodyShort>This assignment cannot be edited here.</BodyShort>
	{/if}
</section>

<style>
	section {
		overflow-wrap: anywhere;
	}
	.condition-code {
		width: fit-content;
		max-width: 100%;
		border: var(--sh-border-width) solid var(--border);
		border-radius: var(--nais-radius-8);
		overflow: hidden;
	}
	.condition-code :global(pre) {
		margin: 0;
	}
	.condition-code :global(code.hljs) {
		padding: var(--nais-space-8) var(--nais-space-12);
		overflow-wrap: anywhere;
	}
	.settings-list + :global(p) {
		margin-top: var(--nais-space-16);
	}
</style>
