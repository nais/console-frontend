<script lang="ts">
	import { Alert } from '#lib/shadcn/ui/index.js';
	import GraphErrors from '#lib/ui/GraphErrors.svelte';
	import type { PageProps } from './$types';
	import { hasApproval } from './conditions';
	import GrantOverview from './GrantOverview.svelte';

	let { data }: PageProps = $props();
	const { TeamAccessPermissions, TeamAccessGrantSubjects, UserInfo } = $derived(data);
	const caller = $derived($UserInfo.data?.me);
	const callerID = $derived(caller && 'id' in caller ? caller.id : undefined);
	const canRead = $derived(
		callerID &&
			$TeamAccessPermissions.data?.me.id === callerID &&
			$TeamAccessPermissions.variables?.team === data.teamSlug &&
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
		team={data.teamSlug}
		inheritance={data.inheritance}
		canReadInherited={data.canReadInherited}
		canManage={!!canManage}
		canAssign={!!canAssign}
		subjects={$TeamAccessGrantSubjects.data?.team.accessGrantSubjects}
		fetching={$TeamAccessGrantSubjects.fetching}
		errors={[...($TeamAccessGrantSubjects.errors ?? []), ...data.grantDetailErrors]}
		grantDetails={data.grantDetails}
		filters={data.filters}
		roleSearch={data.roleSearch}
	/>
{:else}
	<Alert variant="warning">Access to this team's role assignments has not been approved.</Alert>
{/if}
