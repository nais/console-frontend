import { load_Repositories, RepositoryOrderField } from '$houdini';
import { loadActionAccess } from '#lib/domain/access/actionAccess.js';
import type { TeamRepositoryFilter } from '$houdini/graphql/inputs';
import { urlToOrderDirection, urlToOrderField } from '#lib/ui/OrderByMenu.svelte';
import { addPageMeta } from '#lib/utils/pageMeta.js';
import { get } from 'svelte/store';

const rows = 25;

export async function load(event) {
	const filter: string = event.url.searchParams.get('filter') || '';
	const after = event.url.searchParams.get('after') || '';
	const before = event.url.searchParams.get('before') || '';

	event.depends('console:repositories');
	const [result, repositoryCreateAccess] = await Promise.all([
		load_Repositories({
			event,
			blocking: true,
			variables: {
				team: event.params.team,
				orderBy: {
					field: urlToOrderField(RepositoryOrderField, RepositoryOrderField.NAME, event.url),
					direction: urlToOrderDirection(event.url)
				},
				...(before ? { before, last: rows } : { after, first: rows }),
				filter: { name: filter } as TeamRepositoryFilter
			}
		}),
		loadActionAccess(
			event,
			{ teamSlug: event.params.team },
			['repositories.create'],
			'on this team'
		)
	]);
	const repositories = get(result.Repositories).data?.team.repositories.edges ?? [];
	const repositoryDeleteAccess = Object.fromEntries(
		await Promise.all(
			repositories.map(
				async ({ node }) =>
					[
						node.id,
						await loadActionAccess(
							event,
							{ targetID: node.id },
							['repositories.delete'],
							'on this repository'
						)
					] as const
			)
		)
	);
	return {
		...(await addPageMeta(event, {
			title: 'Repositories',
			pageHeaderTitle: '',
			docPath: '/build/how-to/build-and-deploy/#authorize-your-github-repository-for-deployment'
		})),
		...result,
		repositoryCreateAccess,
		repositoryDeleteAccess
	};
}
