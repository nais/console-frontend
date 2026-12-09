import { load_TeamWebhooks, load_TeamWebhooksActivity } from '$houdini';
import { loadActionAccess } from '#lib/domain/access/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';

const rows = 20;

export async function load(event) {
	await event.parent();
	const after = event.url.searchParams.get('after') || '';
	const before = event.url.searchParams.get('before') || '';
	const [webhooks, activity, webhookCreateAccess] = await Promise.all([
		load_TeamWebhooks({
			event,
			variables: {
				team: event.params.team,
				...(before ? { before, last: rows } : { after, first: rows })
			}
		}),
		load_TeamWebhooksActivity({ event, variables: { team: event.params.team } }),
		loadActionAccess(event, { teamSlug: event.params.team }, ['webhooks.create'], 'on this team')
	]);

	return {
		...(await addPageMeta(event, {
			title: 'Webhooks',
			pageHeaderTitle: 'Team Settings',
			breadcrumbs: [{ label: 'Team Settings', href: '/team/[team]/settings' }]
		})),
		...webhooks,
		...activity,
		webhookCreateAccess
	};
}
