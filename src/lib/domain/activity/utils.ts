import { base as consoleBase } from '$app/paths';
import { ActivityLogEntryResourceType, type ActivityLogEntryResourceType$options } from '$houdini';

export const activityLogResourceLink = (
	environmentName: string,
	resourceType: ActivityLogEntryResourceType$options,
	resourceName: string,
	teamSlug: string | null
) => {
	switch (resourceType) {
		case ActivityLogEntryResourceType.APP:
			return `${consoleBase}/team/${teamSlug}/${environmentName}/app/${resourceName}`;
		case ActivityLogEntryResourceType.JOB:
			return `${consoleBase}/team/${teamSlug}/${environmentName}/job/${resourceName}`;
		case ActivityLogEntryResourceType.UNLEASH:
			return `${consoleBase}/team/${teamSlug}/unleash`;
		case ActivityLogEntryResourceType.SECRET:
			return `${consoleBase}/team/${teamSlug}/${environmentName}/secret/${resourceName}`;
		case ActivityLogEntryResourceType.TEAM:
			return `${consoleBase}/team/${teamSlug}`;
		case ActivityLogEntryResourceType.OPENSEARCH:
			return `${consoleBase}/team/${teamSlug}/${environmentName}/opensearch/${resourceName}`;
		case ActivityLogEntryResourceType.REPOSITORY:
			return `${consoleBase}/team/${teamSlug}/repositories`;
		case ActivityLogEntryResourceType.VALKEY:
			return `${consoleBase}/team/${teamSlug}/${environmentName}/valkey/${resourceName}`;
		default:
			return null;
	}
};

export function resourceTypeToText(type: string) {
	switch (type) {
		case 'APP':
			return 'Application';
		case 'JOB':
			return 'Job';
		case 'VALKEY':
			return 'Valkey';
		case 'OPENSEARCH':
			return 'OpenSearch';
		case 'SERVICE_ACCOUNT':
			return 'Service account';
		default:
			return 'Resource';
	}
}
