import { load_Unleash, load_UnleashReleaseChannels } from '$houdini';
import { loadActionAccess } from '#lib/domain/access/actionAccess.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error } from '@sveltejs/kit';
import { get } from 'svelte/store';

export async function load(event) {
	event.depends('console:unleash');
	const parent = await event.parent();
	const userInfoData = get(parent.UserInfo);

	if (userInfoData.data?.features.unleash.enabled === false) {
		error(404, 'Unleash not enabled');
	}

	const [unleashData, channels] = await Promise.all([
		load_Unleash({
			event,
			blocking: true,
			variables: {
				team: event.params.team
			}
		}),
		load_UnleashReleaseChannels({ event })
	]);
	const id = get(unleashData.Unleash).data?.team.unleash?.id;
	return {
		...(await addPageMeta(event, { title: 'Unleash', docPath: '/services/feature-toggling' })),
		...unleashData,
		...channels,
		unleashAccess: id
			? await loadActionAccess(
					event,
					{ targetID: id },
					['unleash.update', 'unleash.delete'],
					'on this Unleash instance'
				)
			: await loadActionAccess(
					event,
					{ teamSlug: event.params.team },
					['unleash.create'],
					'on this team'
				)
	};
}
