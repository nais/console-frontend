<script lang="ts">
	import AssignRole from '../../../team/[team]/settings/access_roles/AssignRole.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const { UserInfo } = $derived(data);
	const caller = $derived($UserInfo.data?.me);
</script>

{#if caller && 'id' in caller}
	{#key caller.id}
		{#key form}
			<AssignRole
				callerID={caller.id}
				TeamAccessPermissions={data.TeamAccessPermissions}
				TeamAccessRoles={data.TenantAccessRoles}
				TeamAccessUsers={data.TeamAccessUsers}
				TeamAccessTeamServiceAccounts={data.TeamAccessServiceAccounts}
				formData={form}
			/>
		{/key}
	{/key}
{/if}
