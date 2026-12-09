import { load_Members, OrderDirection, TeamMemberOrderField } from '$houdini';
import { urlToOrderDirection, urlToOrderField } from '#lib/ui/OrderByMenu.svelte';
import { addPageMeta } from '#lib/utils/pageMeta.js';

const rows = 25;

export async function load(event) {
	const after = event.url.searchParams.get('after') || '';
	const before = event.url.searchParams.get('before') || '';
	const sortField = urlToOrderField(TeamMemberOrderField, TeamMemberOrderField.NAME, event.url);
	return {
		...(await addPageMeta(event, {
			title: 'Members',
			pageHeaderTitle: '',
			docPath: '/explanations/team'
		})),
		...(await load_Members({
			event,
			variables: {
				team: event.params.team,
				orderBy: {
					field:
						sortField === TeamMemberOrderField.ROLE
							? TeamMemberOrderField.MEMBERSHIP_TYPE
							: sortField,
					direction: urlToOrderDirection(event.url, OrderDirection.ASC)
				},
				...(before ? { before, last: rows } : { after, first: rows })
			}
		}))
	};
}
