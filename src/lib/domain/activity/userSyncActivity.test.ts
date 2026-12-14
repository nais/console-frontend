import { JSDOM } from 'jsdom';
import { render } from 'svelte/server';
import { readable } from 'svelte/store';
import { vi } from 'vitest';
import ActivityLogListItem from '../list-items/ActivityLogListItem.svelte';

const fixture = vi.hoisted(() => ({ data: {} }));

vi.mock('$houdini', () => ({
	graphql: () => ({}),
	fragment: () => readable(fixture.data)
}));
vi.mock('$app/state', () => ({
	page: { url: new URL('https://console.example.com/activity-log'), data: { tenantName: 'nais' } }
}));

const user = { userName: 'Ada Nord', userEmail: 'ada@example.com' };

async function renderEntry(__typename: string, userSyncUser?: object) {
	fixture.data = {
		__typename,
		id: 'sync-event',
		actor: 'user-sync',
		createdAt: new Date('2026-12-01T10:00:00Z'),
		resourceName: user.userEmail,
		resourceType: 'USER_SYNC',
		teamSlug: null,
		...(userSyncUser && { userSyncUser })
	};
	const { body } = await render(ActivityLogListItem, {
		props: { item: { ' $fragments': { ActivityLogEntryFragment: {} } }, showTeam: true }
	});
	const { document } = new JSDOM(body).window;
	return (document.body.textContent ?? '').replaceAll(/\s+/g, ' ');
}

test.each([
	['UserSyncAdminGrantedActivityLogEntry', undefined, 'Granted admin access to ada@example.com.'],
	['UserSyncAdminRevokedActivityLogEntry', undefined, 'Revoked admin access from ada@example.com.'],
	[
		'UserSyncRoleAssignedActivityLogEntry',
		{ ...user, roleName: 'Viewer' },
		'Assigned role Viewer to Ada Nord (ada@example.com).'
	],
	[
		'UserSyncRoleRevokedActivityLogEntry',
		{ ...user, roleName: null },
		'Revoked a role from Ada Nord (ada@example.com).'
	],
	['UserSyncUserCreatedActivityLogEntry', user, 'Created user Ada Nord (ada@example.com).'],
	['UserSyncUserDeletedActivityLogEntry', undefined, 'Deleted user ada@example.com.']
] as const)('shows a readable activity summary for %s', async (type, details, summary) => {
	const text = await renderEntry(type, details);
	expect(text).toContain(summary);
});

test('shows known profile changes without treating an unknown previous value as an addition', async () => {
	const text = await renderEntry('UserSyncUserUpdatedActivityLogEntry', {
		...user,
		oldUserName: 'Ada Hansen',
		oldUserEmail: null
	});

	expect(text).toContain('Updated user Ada Nord (ada@example.com).');
	expect(text).toContain('Updated fields');
	expect(text).toContain('Before Ada Hansen');
	expect(text).toContain('After Ada Nord');
	expect(text).not.toContain('Added');
});
