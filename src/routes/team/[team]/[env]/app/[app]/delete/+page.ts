import { load_DeleteAppPage } from '$houdini';
import { appPermissions, requireWorkloadActionAccess } from '#lib/domain/workload/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	const { workloadAccess } = await event.parent();
	requireWorkloadActionAccess(workloadAccess, appPermissions.delete);

	return {
		...(await addPageMeta(event, { title: `Delete ${event.params.app}` })),
		...(await load_DeleteAppPage({
			event,
			variables: {
				team: event.params.team,
				env: event.params.env,
				app: event.params.app
			}
		}))
	};
}
