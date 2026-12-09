import type { WorkloadActionAccess$result } from '$houdini';
import type { LoadEvent } from '@sveltejs/kit';
import { readable } from 'svelte/store';
import { expect, it, vi } from 'vitest';
import { load as loadDeleteApp } from '../../../routes/team/[team]/[env]/app/[app]/delete/+page.js';
import { load as loadResizeApp } from '../../../routes/team/[team]/[env]/app/[app]/resize/+page.js';
import { load as loadEditJob } from '../../../routes/team/[team]/[env]/job/[job]/env/+page.js';
import {
	appPermissions,
	canPerformWorkloadAction,
	jobPermissions,
	loadWorkloadAccess,
	workloadActionDisabledReason,
	type WorkloadAccess
} from './actionAccess.js';

const mocks = vi.hoisted(() => ({
	access: vi.fn(),
	appDelete: vi.fn(),
	appResize: vi.fn()
}));

vi.mock('$houdini', () => ({
	load_WorkloadActionAccess: mocks.access,
	load_DeleteAppPage: mocks.appDelete,
	load_ResizeApplicationData: mocks.appResize,
	ViewerAccessDecision: {
		ALLOWED: 'ALLOWED',
		DENIED: 'DENIED',
		UNRESOLVED_ATTRIBUTES: 'UNRESOLVED_ATTRIBUTES'
	}
}));
vi.mock('#lib/utils/pageMeta.js', () => ({ addPageMeta: async () => ({}) }));

function respond(viewerAccess: WorkloadActionAccess$result['viewerAccess']) {
	mocks.access.mockResolvedValue({
		WorkloadActionAccess: readable({ data: { viewerAccess }, errors: null })
	});
}

it('batches exact checks for the current workload and keeps independent action decisions', async () => {
	respond([
		{ permission: appPermissions.delete, availability: null, allowed: false, decision: 'DENIED' },
		{ permission: appPermissions.restart, availability: null, allowed: true, decision: 'ALLOWED' },
		{
			permission: appPermissions.update,
			availability: null,
			allowed: false,
			decision: 'UNRESOLVED_ATTRIBUTES'
		}
	]);
	const event = {} as LoadEvent;
	const exactTarget = {
		targetID: 'app-id',
		checkAvailability: false,
		requireDirectTeamGrant: false
	};

	const access = await loadWorkloadAccess(event, 'app-id', Object.values(appPermissions));

	expect(mocks.access).toHaveBeenCalledWith({
		event,
		blocking: true,
		variables: {
			checks: [
				{ ...exactTarget, permission: appPermissions.restart },
				{ ...exactTarget, permission: appPermissions.update },
				{ ...exactTarget, permission: appPermissions.delete }
			]
		}
	});
	expect(canPerformWorkloadAction(access, 'app-id', appPermissions.restart)).toBe(true);
	expect(canPerformWorkloadAction(access, 'app-id', appPermissions.update)).toBe(false);
	expect(canPerformWorkloadAction(access, 'app-id', appPermissions.delete)).toBe(false);
	expect(canPerformWorkloadAction(access, 'another-app-id', appPermissions.restart)).toBe(false);
	expect(workloadActionDisabledReason(access, 'app-id', appPermissions.restart)).toBeUndefined();
	expect(workloadActionDisabledReason(access, 'app-id', appPermissions.update)).toBe(
		'Requires applications.update on this application.'
	);
});

it('does not trust an incomplete permission response', async () => {
	respond([
		{ permission: appPermissions.restart, availability: null, allowed: true, decision: 'ALLOWED' }
	]);

	const access = await loadWorkloadAccess({} as LoadEvent, 'app-id', Object.values(appPermissions));

	expect(access?.failed).toBe(true);
	expect(canPerformWorkloadAction(access, 'app-id', appPermissions.restart)).toBe(false);
	expect(workloadActionDisabledReason(access, 'app-id', appPermissions.restart)).toBe(
		'Unable to check permissions. Refresh to try again.'
	);
});

it('shows only the deletion explanation when all actions are authorized', () => {
	const access: WorkloadAccess = {
		targetID: 'job-id',
		allowed: [jobPermissions.trigger],
		failed: false
	};
	const deletionReason = 'Unavailable while this job is being deleted.';

	expect(
		workloadActionDisabledReason(access, 'job-id', jobPermissions.trigger, deletionReason)
	).toBe(deletionReason);
	expect(workloadActionDisabledReason(access, 'job-id', jobPermissions.delete)).toBe(
		'Requires jobs.delete on this job.'
	);
	expect(
		workloadActionDisabledReason(access, 'other-job-id', jobPermissions.trigger, deletionReason)
	).toBe('Unable to check permissions. Refresh to try again.');
});

it('opens a directly linked resize form for a non-member with update access, but not delete', async () => {
	mocks.appResize.mockResolvedValue({ ResizeApplicationData: {} });
	const access: WorkloadAccess = {
		targetID: 'app-id',
		allowed: [appPermissions.update],
		failed: false
	};
	const event = {
		params: { team: 'example', env: 'dev', app: 'app' },
		parent: async () => ({ workloadAccess: access, viewerIsMember: false })
	};

	await expect(loadResizeApp(event as Parameters<typeof loadResizeApp>[0])).resolves.toHaveProperty(
		'ResizeApplicationData'
	);
	await expect(loadDeleteApp(event as Parameters<typeof loadDeleteApp>[0])).rejects.toMatchObject({
		status: 403
	});
	expect(mocks.appDelete).not.toHaveBeenCalled();
});

it('does not let team membership bypass a job permission denial or check failure', async () => {
	const access: WorkloadAccess = {
		targetID: 'job-id',
		allowed: [jobPermissions.trigger],
		failed: false
	};
	const event = {
		params: { team: 'example', env: 'dev', job: 'job' },
		parent: async () => ({ workloadAccess: access, viewerIsMember: true })
	} as Parameters<typeof loadEditJob>[0];

	await expect(loadEditJob(event)).rejects.toMatchObject({ status: 403 });
	access.failed = true;
	await expect(loadEditJob(event)).rejects.toMatchObject({ status: 503 });
});
