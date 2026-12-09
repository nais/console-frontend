import { load_UpdateOpenSearchData } from '$houdini';
import { requireActionAccess } from '#lib/domain/access/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error } from '@sveltejs/kit';
import { get } from 'svelte/store';

export async function load(event) {
	const { params } = event;

	const isManagedByConsole = !params.opensearch.startsWith(`opensearch-${params.team}-`);
	if (!isManagedByConsole) {
		error(422, `This OpenSearch instance is not managed by Console.`);
	}

	const data = await load_UpdateOpenSearchData({
		event,
		blocking: true,
		variables: { environment: params.env, team: params.team, name: params.opensearch }
	});
	const id = get(data.UpdateOpenSearchData).data?.team.environment.openSearch.id;
	if (!id) error(404, 'OpenSearch instance not found.');
	await requireActionAccess(event, { targetID: id }, 'opensearches.update');
	return { ...(await addPageMeta(event, { title: 'Edit' })), ...data };
}
