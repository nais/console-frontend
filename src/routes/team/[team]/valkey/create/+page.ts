import {
	AccessAvailability,
	load_CreateValkeyAvailability,
	load_CreateValkeyEnvironments
} from '$houdini';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error } from '@sveltejs/kit';
import { get } from 'svelte/store';

export async function load(event) {
	const { parent } = event;

	const data = await parent();

	const access = await load_CreateValkeyAvailability({
		event,
		variables: { team: event.params.team },
		blocking: true
	});
	const result = get(access.CreateValkeyAvailability);
	const status = result.data?.viewerAccess[0];

	if (result.errors?.length || !status || (!status.preview && status.availability == null)) {
		error(503, 'Unable to check access to create Valkey. Try refreshing the page.');
	}

	if (
		status.preview ? !data.viewerIsMember : status.availability === AccessAvailability.UNAVAILABLE
	) {
		error(403, 'You do not have access to this page');
	}

	return {
		...access,
		...(await addPageMeta(event, {
			title: 'Create',
			breadcrumbs: [
				{
					label: 'Valkey Instances',
					href: `/team/[team]/valkey`
				}
			]
		})),
		...(await load_CreateValkeyEnvironments({ event, variables: { slug: event.params.team } }))
	};
}
