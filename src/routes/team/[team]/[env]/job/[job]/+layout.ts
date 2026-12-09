import { load_JobLayout } from '$houdini';
import { jobPermissions, loadWorkloadAccess } from '#lib/domain/workload/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { get } from 'svelte/store';

export async function load(event) {
	const jobLayout = await load_JobLayout({
		event,
		blocking: true,
		variables: {
			team: event.params.team,
			env: event.params.env,
			job: event.params.job
		}
	});
	const job = get(jobLayout.JobLayout).data?.team?.environment?.job;
	const workloadAccess = await loadWorkloadAccess(event, job?.id, Object.values(jobPermissions));

	if (event.route.id === '/team/[team]/[env]/job/[job]') {
		return {
			...jobLayout,
			workloadAccess,
			...(await addPageMeta(event, {
				pageHeaderTitle: event.params.job
			}))
		};
	}
	return {
		...jobLayout,
		workloadAccess,
		...(await addPageMeta(event, {
			pageHeaderTitle: event.params.job,
			breadcrumbs: [
				{
					label: event.params.job,
					href: '/team/[team]/[env]/job/[job]'
				}
			]
		}))
	};
}
