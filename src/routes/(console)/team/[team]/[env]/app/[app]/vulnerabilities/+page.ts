import { load_WorkloadFindings } from '$houdini';
import {
	includeSuppressedWorkloadFindings,
	initialWorkloadFindingsVariables
} from '#lib/domain/vulnerability/workloadFindings.js';
import { addPageMeta } from '#lib/utils/pageMeta.js';

export async function load(event) {
	const showSuppressed = includeSuppressedWorkloadFindings(event.url.searchParams);
	return {
		...(await addPageMeta(event, { title: 'Vulnerabilities' })),
		...(await load_WorkloadFindings({
			event,
			blocking: true,
			variables: initialWorkloadFindingsVariables(
				event.params.team,
				event.params.env,
				event.params.app,
				showSuppressed
			)
		})),
		showSuppressed
	};
}
