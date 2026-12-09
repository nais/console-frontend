import { load_WebhookEventTypes } from '$houdini';
import { requireActionAccess } from '#lib/domain/access/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { get } from 'svelte/store';

export async function load(event) {
	const { WebhookSettings } = await event.parent();
	await requireActionAccess(event, { targetID: event.params.webhookId }, 'webhooks.update');
	const node = get(WebhookSettings).data?.node;
	const name = node?.__typename === 'WebhookSubscription' ? node.name : 'Webhook';

	return {
		...(await addPageMeta(event, {
			title: 'Edit webhook',
			pageHeaderTitle: 'Team Settings',
			breadcrumbs: [
				{ label: 'Team Settings', href: '/team/[team]/settings' },
				{ label: 'Webhooks', href: '/team/[team]/settings/webhooks' },
				{ label: name, href: '/team/[team]/settings/webhooks/[webhookId]' }
			]
		})),
		...(await load_WebhookEventTypes({ event }))
	};
}
