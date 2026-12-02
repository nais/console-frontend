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
	page: { url: new URL('https://console.example.com/activity-log') }
}));

test.each([
	['team', 'example', 'Granted Valkey editor to recipient@example.com', false],
	['tenant (team grant)', 'example', 'Updated the Valkey editor grant for svc-deploy', true],
	['tenant (tenant grant)', null, 'Revoked the Valkey editor grant for recipient@example.com', true]
])('renders access grant activity in the %s log', async (_, teamSlug, message, showTeam) => {
	fixture.data = {
		__typename: 'AccessGrantActivityLogEntry',
		id: 'grant-event',
		actor: 'operator@example.com',
		createdAt: new Date('2026-12-01T10:00:00Z'),
		message,
		resourceType: 'ACCESS_GRANT',
		environmentName: null,
		teamSlug
	};

	const { body } = await render(ActivityLogListItem, {
		props: {
			item: { ' $fragments': { ActivityLogEntryFragment: {} } },
			showTeam
		}
	});

	expect(body).toContain(message);
	expect(body).toContain('operator@example.com');
	expect(body).toContain('datetime="2026-12-01T10:00:00.000Z"');
	if (showTeam && teamSlug) {
		expect(body).toContain('href="/team/example"');
	} else {
		expect(body).not.toContain('href="/team/');
	}
});
