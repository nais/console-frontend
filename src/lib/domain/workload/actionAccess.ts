import { load_WorkloadActionAccess, ViewerAccessDecision } from '$houdini';
import { error, type LoadEvent } from '@sveltejs/kit';
import { get } from 'svelte/store';

export const appPermissions = {
	restart: 'applications.restart',
	update: 'applications.update',
	delete: 'applications.delete'
} as const;

export const jobPermissions = {
	trigger: 'jobs.trigger',
	update: 'jobs.update',
	delete: 'jobs.delete'
} as const;

type ValueOf<T> = T[keyof T];
type WorkloadPermission = ValueOf<typeof appPermissions> | ValueOf<typeof jobPermissions>;

export type WorkloadAccess = {
	targetID: string;
	allowed: WorkloadPermission[];
	failed: boolean;
};

export async function loadWorkloadAccess(
	event: LoadEvent,
	targetID: string | undefined,
	permissions: WorkloadPermission[]
): Promise<WorkloadAccess | null> {
	if (!targetID) return null;

	const { WorkloadActionAccess } = await load_WorkloadActionAccess({
		event,
		variables: {
			checks: permissions.map((permission) => ({
				targetID,
				permission,
				checkAvailability: false,
				requireDirectTeamGrant: false
			}))
		},
		blocking: true
	});
	const result = get(WorkloadActionAccess);
	const statuses = result.data?.viewerAccess;
	const failed =
		!!result.errors?.length ||
		statuses?.length !== permissions.length ||
		permissions.some(
			(permission) =>
				statuses.filter(
					(status) => status.permission === permission && status.availability === null
				).length !== 1
		);
	const allowed = failed
		? []
		: permissions.filter((permission) =>
				statuses.some(
					(status) =>
						status.permission === permission &&
						status.allowed &&
						status.decision === ViewerAccessDecision.ALLOWED
				)
			);

	return { targetID, allowed, failed };
}

export function canPerformWorkloadAction(
	access: WorkloadAccess | null,
	targetID: string,
	permission: WorkloadPermission
) {
	return access?.targetID === targetID && !access.failed && access.allowed.includes(permission);
}

export function workloadActionDisabledReason(
	access: WorkloadAccess | null,
	targetID: string,
	permission: WorkloadPermission,
	unavailableReason?: string
) {
	if (!access || access.failed || access.targetID !== targetID) {
		return 'Unable to check permissions. Refresh to try again.';
	}
	if (!canPerformWorkloadAction(access, targetID, permission)) {
		const workload = permission.startsWith('jobs.') ? 'job' : 'application';
		return `Requires ${permission} on this ${workload}.`;
	}
	return unavailableReason;
}

export function requireWorkloadActionAccess(
	access: WorkloadAccess | null,
	permission: WorkloadPermission
) {
	if (!access) error(404, 'Workload not found.');
	if (access.failed) error(503, 'Unable to check workload permissions. Try refreshing the page.');
	if (!access.allowed.includes(permission)) {
		error(403, 'You do not have permission to perform this action.');
	}
}
