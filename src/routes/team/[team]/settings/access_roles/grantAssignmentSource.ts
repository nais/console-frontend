import type { AccessGrantAssignmentSource$options } from '$houdini';

export const assignmentSourceLabels: Record<AccessGrantAssignmentSource$options, string> = {
	TEAM_MEMBERSHIP: 'From team membership',
	DIRECT: 'Assigned directly',
	MANAGED: 'Managed by its source'
};
