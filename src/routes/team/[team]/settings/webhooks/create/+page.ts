import { load_WebhookEventTypes } from '$houdini';
import { requireActionAccess } from '#lib/domain/access/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	await event.parent();
	await requireActionAccess(event, { teamSlug: event.params.team }, 'webhooks.create');

	return {
		...(await addPageMeta(event, {
			title: 'Create webhook',
			pageHeaderTitle: 'Team Settings',
			breadcrumbs: [
				{ label: 'Team Settings', href: '/team/[team]/settings' },
				{ label: 'Webhooks', href: '/team/[team]/settings/webhooks' }
			]
		})),
		...(await load_WebhookEventTypes({ event }))
	};
}
