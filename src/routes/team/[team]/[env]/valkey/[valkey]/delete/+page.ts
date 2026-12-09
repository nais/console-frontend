import { load_DeleteValkeyData } from '$houdini';
import { requireActionAccess } from '#lib/domain/access/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error } from '@sveltejs/kit';
import { get } from 'svelte/store';

export async function load(event) {
	const { params } = event;

	const isManagedByConsole = !params.valkey.startsWith(`valkey-${params.team}-`);
	if (!isManagedByConsole) {
		error(422, 'This Valkey instance is not managed by Console.');
	}

	const data = await load_DeleteValkeyData({
		event,
		blocking: true,
		variables: { environment: params.env, team: params.team, name: params.valkey }
	});
	const id = get(data.DeleteValkeyData).data?.team.environment.valkey.id;
	if (!id) error(404, 'Valkey instance not found.');
	await requireActionAccess(event, { targetID: id }, 'valkeys.delete');
	return { ...(await addPageMeta(event, { title: 'Delete' })), ...data };
}
