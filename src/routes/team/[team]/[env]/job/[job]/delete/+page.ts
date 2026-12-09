import { load_DeleteJobPage } from '$houdini';
import { jobPermissions, requireWorkloadActionAccess } from '#lib/domain/workload/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	const { workloadAccess } = await event.parent();
	requireWorkloadActionAccess(workloadAccess, jobPermissions.delete);

	return {
		...(await addPageMeta(event, { title: 'Delete' })),
		...(await load_DeleteJobPage({
			event,
			variables: {
				team: event.params.team,
				env: event.params.env,
				job: event.params.job
			}
		}))
	};
}
