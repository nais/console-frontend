<script lang="ts">
	import { Alert } from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import { hasApproval } from '../../team/[team]/settings/access_roles/conditions';
	import GrantOverview from '../../team/[team]/settings/access_roles/GrantOverview.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const { TeamAccessPermissions, TenantAccessGrantSubjects, UserInfo } = $derived(data);
	const caller = $derived($UserInfo.data?.me);
	const canRead = $derived(
		caller &&
			'id' in caller &&
			$TeamAccessPermissions.data?.me.id === caller.id &&
			!$TeamAccessPermissions.variables?.team &&
			!$TeamAccessPermissions.fetching &&
			!$TeamAccessPermissions.errors?.length &&
			hasApproval($TeamAccessPermissions.data, 'iam.bindings.read')
	);
	const canManage = $derived(
		canRead && hasApproval($TeamAccessPermissions.data, 'iam.bindings.manage')
	);
	const canAssign = $derived(
		canManage || (canRead && hasApproval($TeamAccessPermissions.data, 'iam.bindings.manage_admins'))
	);
</script>

<GraphErrors errors={$TeamAccessPermissions.errors} />
{#if canRead}
	<GrantOverview
		canManage={!!canManage}
		canAssign={!!canAssign}
		subjects={$TenantAccessGrantSubjects.data?.accessGrantSubjects}
		fetching={$TenantAccessGrantSubjects.fetching}
		errors={[...($TenantAccessGrantSubjects.errors ?? []), ...data.grantDetailErrors]}
		grantDetails={data.grantDetails}
		filters={data.filters}
		roleSearch={data.roleSearch}
	/>
{:else}
	<Alert variant="warning">Access to tenant role assignments has not been approved.</Alert>
{/if}
