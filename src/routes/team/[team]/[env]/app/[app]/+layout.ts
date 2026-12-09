import { load_AppLayout } from '$houdini';
import { appPermissions, loadWorkloadAccess } from '#lib/domain/workload/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { get } from 'svelte/store';

export async function load(event) {
	const appLayout = await load_AppLayout({
		event,
		blocking: true,
		variables: {
			team: event.params.team,
			env: event.params.env,
			app: event.params.app
		}
	});
	const app = get(appLayout.AppLayout).data?.team?.environment?.application;
	const workloadAccess = await loadWorkloadAccess(event, app?.id, Object.values(appPermissions));

	if (event.route.id === '/team/[team]/[env]/app/[app]') {
		return {
			...appLayout,
			workloadAccess,
			...(await addPageMeta(event, {
				pageHeaderTitle: event.params.app
			}))
		};
	}
	return {
		...appLayout,
		workloadAccess,
		...(await addPageMeta(event, {
			pageHeaderTitle: event.params.app,
			breadcrumbs: [
				{
					label: event.params.app,
					href: '/team/[team]/[env]/app/[app]'
				}
			]
		}))
	};
}
