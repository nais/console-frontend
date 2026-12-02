<script lang="ts">
	import AssignRole from '../AssignRole.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const { UserInfo } = $derived(data);
	const caller = $derived($UserInfo.data?.me);
	const callerID = $derived(caller && 'id' in caller ? caller.id : undefined);
</script>

{#if callerID}
	{#key `${callerID}:${data.teamSlug}`}
		{#key form}
			<AssignRole
				team={data.teamSlug}
				{callerID}
				TeamAccessPermissions={data.TeamAccessPermissions}
				TeamAccessRoles={data.TeamAccessRoles}
				TeamAccessUsers={data.TeamAccessUsers}
				TeamAccessTeamServiceAccounts={data.TeamAccessTeamServiceAccounts}
				formData={form}
			/>
		{/key}
	{/key}
{/if}
