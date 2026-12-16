import { addPageMeta } from '#lib/utils/pageMeta.js';
import { load_TeamSettings } from '$houdini';

export async function load(event) {
	const parent = await event.parent();
	const canReadDeployKey = parent.viewerIsMember && !parent.legacyDeployDisabled;
	return {
		...(await addPageMeta(event, { title: 'Team Settings' })),
		...(await load_TeamSettings({
			event,
			...(canReadDeployKey && { blocking: true, policy: 'NetworkOnly' }),
			variables: {
				team: event.params.team,
				viewerIsMember: parent.viewerIsMember ?? false,
				legacyDeployDisabled: parent.legacyDeployDisabled
			}
		}))
	};
}
