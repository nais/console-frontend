<script lang="ts">
	import FieldChanges from '../../FieldChanges.svelte';
	import Meta from '../../Meta.svelte';
	import type { ActivityLogEntry, TimelineModes } from './types';

	const summaries = {
		UserSyncAdminGrantedActivityLogEntry: 'Granted admin access to',
		UserSyncAdminRevokedActivityLogEntry: 'Revoked admin access from',
		UserSyncRoleAssignedActivityLogEntry: 'Assigned',
		UserSyncRoleRevokedActivityLogEntry: 'Revoked',
		UserSyncUserCreatedActivityLogEntry: 'Created user',
		UserSyncUserDeletedActivityLogEntry: 'Deleted user',
		UserSyncUserUpdatedActivityLogEntry: 'Updated user'
	} as const;

	type UserSyncType = keyof typeof summaries;
	type UserSyncEntry = {
		[Type in UserSyncType]: ActivityLogEntry<Type> & { __typename: Type };
	}[UserSyncType];

	let { data, mode = 'full' }: { data: UserSyncEntry; mode?: TimelineModes } = $props();

	const user = $derived('userSyncUser' in data ? data.userSyncUser : undefined);
	const email = $derived(user?.userEmail || data.resourceName);
	const name = $derived(user?.userName);
	const changes = $derived.by(() => {
		if (data.__typename !== 'UserSyncUserUpdatedActivityLogEntry') return [];
		const { oldUserName, userName, oldUserEmail, userEmail } = data.userSyncUser;
		return [
			{ field: 'Name', oldValue: oldUserName, newValue: userName },
			{ field: 'Email', oldValue: oldUserEmail, newValue: userEmail }
		].filter(({ oldValue, newValue }) => oldValue !== null && oldValue !== newValue);
	});
</script>

<div>
	{summaries[data.__typename]}
	{#if data.__typename === 'UserSyncRoleAssignedActivityLogEntry' || data.__typename === 'UserSyncRoleRevokedActivityLogEntry'}
		{#if data.userSyncUser.roleName}
			role <strong>{data.userSyncUser.roleName}</strong>
		{:else}
			a role
		{/if}
		{data.__typename === 'UserSyncRoleAssignedActivityLogEntry' ? 'to' : 'from'}
	{/if}
	<strong>{name || email}</strong>{#if name && email && name !== email}
		{` (${email})`}{/if}.
	{#if mode === 'full' && changes.length > 0}
		<FieldChanges fields={changes} />
	{/if}
	<Meta
		actor={data.actor === 'user-sync' ? 'User sync' : data.actor}
		createdAt={data.createdAt}
		{mode}
	/>
</div>
