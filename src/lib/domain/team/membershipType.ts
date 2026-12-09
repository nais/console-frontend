import type { TeamMembershipType$options } from '$houdini';

export const membershipTypeLabels: Record<TeamMembershipType$options, string> = {
	OWNER: 'Owner',
	MEMBER: 'Member',
	VIEWER: 'Viewer'
};
