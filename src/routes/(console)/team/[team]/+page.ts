import {
	load_TeamHealth,
	load_TeamOverview,
	load_TeamSummaryCost,
	load_TeamSummaryVulnerabilities
} from '$houdini';
import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	const { legacyDeployDisabled } = await event.parent();
	const to = new Date();
	to.setDate(to.getDate() - 2);
	const from = new Date(to);
	from.setDate(from.getDate() - 60);
	const vulnerabilities = load_TeamSummaryVulnerabilities({
		event,
		blocking: false,
		variables: { team: event.params.team }
	}).then(
		(result) => ({ ...result, vulnerabilitiesLoadFailed: false }),
		(error: unknown) => {
			console.error('Unable to load team vulnerability summary:', error);
			return { TeamSummaryVulnerabilities: null, vulnerabilitiesLoadFailed: true };
		}
	);

	return {
		...(await addPageMeta(event, { title: event.params.team })),
		...(await vulnerabilities),
		...(await load_TeamHealth({
			event,
			variables: {
				teamSlug: event.params.team,
				first: 5
			}
		})),
		...(await load_TeamOverview({
			event,
			variables: {
				team: event.params.team,
				legacyDeployDisabled
			}
		})),
		...(await load_TeamSummaryCost({
			event,
			blocking: true,
			variables: {
				team: event.params.team,
				from,
				to
			}
		}))
	};
}
