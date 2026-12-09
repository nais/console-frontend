import { load_Secrets, OrderDirection, SecretOrderField } from '$houdini';
import type { SecretFilter } from '$houdini/graphql/inputs';
import { parseLabelsParam } from '#lib/domain/labels/labels.js';
import {
	creationPermissions,
	loadCreationAvailability
} from '#lib/domain/persistence/creationAccess.js';
import { urlToOrderDirection, urlToOrderField } from '#lib/ui/OrderByMenu.svelte';
import { addPageMeta } from '#lib/utils/pageMeta.js';

const rows = 25;
export async function load(event) {
	const nameFilter = event.url.searchParams.get('nameFilter') || '';
	const inUse = event.url.searchParams.get('inUse');
	const environments: string[] | undefined =
		event.url.searchParams.get('environments')?.split(',').filter(Boolean) || undefined;

	let filterVar: SecretFilter | undefined = undefined;

	if (inUse === 'true' || inUse === 'false') {
		filterVar = { inUse: inUse === 'true' };
	}

	if (environments?.length) {
		filterVar = { ...filterVar, environments };
	}

	if (nameFilter) {
		filterVar = { ...filterVar, name: nameFilter };
	}

	const labels = parseLabelsParam(event.url.searchParams.get('labels'));
	if (labels) {
		filterVar = { ...filterVar, labels };
	}

	const after = event.url.searchParams.get('after') || '';
	const before = event.url.searchParams.get('before') || '';

	return {
		...(await loadCreationAvailability(event, event.params.team, creationPermissions.secret)),
		...(await addPageMeta(event, {
			title: 'Secrets',
			pageHeaderTitle: '',
			docPath: '/services/secrets'
		})),
		...(await load_Secrets({
			event,
			variables: {
				team: event.params.team,
				orderBy: {
					field: urlToOrderField(SecretOrderField, SecretOrderField.NAME, event.url),
					direction: urlToOrderDirection(event.url, OrderDirection.ASC)
				},
				...(before ? { before, last: rows } : { after, first: rows }),
				filter: filterVar
			}
		}))
	};
}
