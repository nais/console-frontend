import { canViewWebhooks } from '#lib/domain/webhooks/webhooks.js';
import { WebhookManagementAccessStore } from '$houdini';
import { error } from '@sveltejs/kit';

export async function load(event) {
	const store = new WebhookManagementAccessStore();
	const unsubscribe = store.subscribe(() => {});
	const access = await store
		.fetch({ event, variables: { team: event.params.team }, blocking: true })
		.finally(unsubscribe);
	if (access.errors?.length || !access.data) {
		error(500, 'Unable to verify webhook permissions.');
	}
	if (
		!canViewWebhooks({
			...access.data.team,
			isAdmin: access.data.me.__typename === 'User' && access.data.me.isAdmin
		})
	) {
		error(403, 'Only team members, team owners and global administrators can view webhooks.');
	}
	return {};
}
