import { jobPermissions, requireWorkloadActionAccess } from '#lib/domain/workload/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	const { workloadAccess } = await event.parent();
	requireWorkloadActionAccess(workloadAccess, jobPermissions.update);

	return {
		...(await addPageMeta(event, { title: `Set environment variables` }))
	};
}
