import { load_TeamSettings } from '$houdini';
import { loadActionAccess } from '#lib/domain/access/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	const parent = await event.parent();
	const settingsAccess = await loadActionAccess(
		event,
		{ teamSlug: event.params.team },
		parent.viewerIsMember && !parent.legacyDeployDisabled
			? ['teams.update', 'teams.delete', 'deploy_keys.read', 'deploy_keys.update']
			: ['teams.update', 'teams.delete'],
		'on this team'
	);
	return {
		settingsAccess,
		...(await addPageMeta(event, { title: 'Team Settings' })),
		...(await load_TeamSettings({
			event,
			variables: {
				team: event.params.team,
				viewerIsMember: parent.viewerIsMember ?? false,
				legacyDeployDisabled: parent.legacyDeployDisabled
			}
		}))
	};
}
