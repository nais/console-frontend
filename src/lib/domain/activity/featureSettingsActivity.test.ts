import { render } from 'svelte/server';
import { readable } from 'svelte/store';
import { vi } from 'vitest';
import ActivityLogListItem from '../list-items/ActivityLogListItem.svelte';

vi.mock('$houdini', () => ({
	graphql: () => ({}),
	fragment: () =>
		readable({
			__typename: 'FeatureSettingsUpdatedActivityLogEntry',
			id: 'feature-event',
			actor: 'admin@example.com',
			createdAt: new Date('2026-10-07T12:00:00Z'),
			environmentName: 'dev',
			message: 'Updated feature settings for STS',
			resourceName: 'STS',
			resourceType: 'FEATURE_SETTINGS',
			teamSlug: null,
			featureSettingsUpdated: {
				updatedFields: [
					{
						field: 'externalSubjectTokenIssuers.identity',
						oldValue: 'https://identity.example.com/old/',
						newValue: 'https://identity.example.com:443/new/'
					}
				]
			}
		})
}));
vi.mock('$app/state', () => ({
	page: { url: new URL('https://console.example.com/activity-log') }
}));

test('renders environment and change details for a feature settings entry', async () => {
	const { body } = await render(ActivityLogListItem, {
		props: { item: { ' $fragments': { ActivityLogEntryFragment: {} } } }
	});
	expect(body).toContain('Updated feature settings for STS in dev.');
	expect(body).toContain('Updated fields');
	expect(body).toContain('externalSubjectTokenIssuers.identity');
	const html = body.replaceAll(/<!--[\s\S]*?-->/g, '');
	expect(html).toContain(
		'<code>https://identity.example.com/old/</code> → <code>https://identity.example.com:443/new/</code>'
	);
});
