import { formatLocalInput } from '#lib/utils/localDateTime.js';
import { assignmentExpiry, newRoleAssignment, type RoleAssignment } from '../../assignment';

type GrantTerms = { roleID: string; condition: string | null; expiresAt: Date | null };

export function grantAssignment(grant: GrantTerms): RoleAssignment {
	const assignment = newRoleAssignment(grant.roleID);
	if (grant.condition) {
		assignment.conditionMode = 'advanced';
		assignment.advancedCondition = grant.condition;
	}
	if (grant.expiresAt) {
		assignment.expiryMode = 'at';
		assignment.timeZone = 'UTC';
		assignment.localExpiry = formatLocalInput(grant.expiresAt, assignment.timeZone);
	}
	return assignment;
}

export function editedExpiry(assignment: RoleAssignment, original: GrantTerms) {
	if (
		assignment.expiryMode === 'at' &&
		original.expiresAt &&
		assignment.timeZone === 'UTC' &&
		assignment.localExpiry === formatLocalInput(original.expiresAt, 'UTC') &&
		original.expiresAt.getTime() > Date.now()
	) {
		// The input only has minute precision. Keep the exact instant unless the expiry changes.
		return { expiresAt: original.expiresAt, error: null };
	}
	return assignmentExpiry(assignment);
}
