import { load_SetImageVersionData } from '$houdini';
import { appPermissions, requireWorkloadActionAccess } from '#lib/domain/workload/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	const { workloadAccess } = await event.parent();
	requireWorkloadActionAccess(workloadAccess, appPermissions.update);

	return {
		...(await addPageMeta(event, { title: `Set image version for ${event.params.app}` })),
		...(await load_SetImageVersionData({
			event,
			variables: {
				team: event.params.team,
				env: event.params.env,
				app: event.params.app
			}
		}))
	};
}
