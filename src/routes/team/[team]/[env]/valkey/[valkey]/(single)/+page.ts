import { base as consoleBase } from '$app/paths';
import {
	load_Valkey,
	type OrderDirection$options,
	ValkeyAccessOrderField,
	type ValkeyAccessOrderField$options
} from '$houdini';
import { loadActionAccess } from '#lib/domain/access/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { redirect } from '@sveltejs/kit';
import { get } from 'svelte/store';

export async function load(event) {
	const fieldParam = event.url.searchParams.get('field') || ValkeyAccessOrderField.WORKLOAD;
	const field: ValkeyAccessOrderField$options = Object.values(ValkeyAccessOrderField).includes(
		fieldParam as ValkeyAccessOrderField$options
	)
		? (fieldParam as ValkeyAccessOrderField$options)
		: ValkeyAccessOrderField.WORKLOAD;
	const direction: OrderDirection$options =
		event.url.searchParams.get('direction') === 'DESC' ? 'DESC' : 'ASC';

	const loadValkey = await load_Valkey({
		event,
		blocking: true,
		variables: {
			orderBy: { field: field, direction: direction },
			environment: event.params.env,
			team: event.params.team,
			name: event.params.valkey
		}
	});

	const instance = get(loadValkey.Valkey).data?.team.environment.valkey;
	const name = instance?.name;
	if (!!name && name !== event.params.valkey) {
		redirect(307, consoleBase + `/team/${event.params.team}/${event.params.env}/valkey/${name}`);
	}

	return {
		...(await addPageMeta(event, { title: event.params.valkey, docPath: '/persistence/valkey/' })),
		...loadValkey,
		valkeyAccess: await loadActionAccess(
			event,
			instance ? { targetID: instance.id } : undefined,
			['valkeys.update', 'valkeys.delete', 'valkeys.maintenance.start'],
			'on this Valkey instance'
		)
	};
}
