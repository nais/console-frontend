import {
	load_WorkloadActionAccess,
	ViewerAccessDecision,
	WorkloadActionAccessStore,
	type WorkloadActionAccess$input,
	type WorkloadActionAccess$result
} from '$houdini';
import { error, type LoadEvent, type RequestEvent } from '@sveltejs/kit';
import { get } from 'svelte/store';

type Check = WorkloadActionAccess$input['checks'][number];
type Target = Omit<Check, 'permission' | 'checkAvailability' | 'requireDirectTeamGrant'> &
	Partial<Pick<Check, 'requireDirectTeamGrant'>>;
type Decision = 'allowed' | 'denied' | 'unresolved' | 'failed';
type AccessResult = {
	data?: WorkloadActionAccess$result | null;
	errors?: readonly unknown[] | null;
};
const checkFailed = 'Unable to check permissions. Refresh to try again.';

export function permissionRequired(permission: string, scope: string) {
	return `Requires ${permission} ${scope}.`;
}

export function actionDisabledReason(
	access: Readonly<Record<string, string | null>> | null | undefined,
	permission: string
) {
	const reason = access?.[permission];
	return reason === null ? undefined : (reason ?? checkFailed);
}

function checksFor(target: Target, permissions: readonly string[]): Check[] {
	return permissions.map((permission) => ({
		...target,
		permission,
		checkAvailability: false,
		requireDirectTeamGrant: target.requireDirectTeamGrant ?? false
	}));
}

export function actionDecisions(result: AccessResult, permissions: readonly string[]) {
	const statuses = result.errors?.length ? undefined : result.data?.viewerAccess;
	return new Map(
		permissions.map((permission): [string, Decision] => {
			const matches = statuses?.filter((status) => status.permission === permission);
			const status =
				matches?.length === 1 && statuses?.length === permissions.length ? matches[0] : undefined;
			if (!status || status.availability !== null) return [permission, 'failed'];
			if (status.decision === ViewerAccessDecision.ALLOWED && status.allowed === true) {
				return [permission, 'allowed'];
			}
			if (status.decision === ViewerAccessDecision.DENIED && status.allowed === false) {
				return [permission, 'denied'];
			}
			if (
				status.decision === ViewerAccessDecision.UNRESOLVED_ATTRIBUTES &&
				status.allowed === false
			) {
				return [permission, 'unresolved'];
			}
			return [permission, 'failed'];
		})
	);
}

function reasonFor(decision: Decision | undefined, permission: string, scope: string) {
	if (decision === 'allowed') return null;
	if (decision === 'denied') return permissionRequired(permission, scope);
	if (decision === 'unresolved') return 'Unable to check permissions for this target.';
	return checkFailed;
}

export async function loadActionDecisions(
	event: LoadEvent | RequestEvent,
	target: Target,
	permissions: readonly string[]
) {
	try {
		const { WorkloadActionAccess } = await load_WorkloadActionAccess({
			event,
			variables: { checks: checksFor(target, permissions) },
			blocking: true
		});
		return actionDecisions(get(WorkloadActionAccess), permissions);
	} catch {
		return actionDecisions({}, permissions);
	}
}

export async function loadActionAccess(
	event: LoadEvent,
	target: Target | undefined,
	permissions: readonly string[],
	scope: string
): Promise<Record<string, string | null>> {
	if (!target || !permissions.length) return {};
	const decisions = await loadActionDecisions(event, target, permissions);
	return Object.fromEntries(
		permissions.map((permission) => [
			permission,
			reasonFor(decisions.get(permission), permission, scope)
		])
	);
}

export async function checkActionAccess(
	target: Target,
	permission: string,
	scope: string,
	event?: RequestEvent
) {
	try {
		const result = await new WorkloadActionAccessStore().fetch({
			event,
			variables: { checks: checksFor(target, [permission]) },
			policy: 'NetworkOnly'
		});
		return reasonFor(actionDecisions(result, [permission]).get(permission), permission, scope);
	} catch {
		return checkFailed;
	}
}

export async function requireActionAccess(
	event: LoadEvent | RequestEvent,
	target: Target,
	permission: string
) {
	const decision = (await loadActionDecisions(event, target, [permission])).get(permission);
	if (decision === 'denied') error(403, 'You do not have permission to perform this action.');
	if (decision !== 'allowed') error(503, 'Unable to check permissions. Refresh to try again.');
}
