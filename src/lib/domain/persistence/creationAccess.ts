import {
	AccessAvailability,
	load_ResourceCreationAccess,
	ResourceCreationAccessStore,
	ViewerAccessDecision,
	type ResourceCreationAccess$result,
	type UserInfo$result
} from '$houdini';
import type { Label } from '#lib/domain/labels/labels.js';
import { error, type LoadEvent, type RequestEvent } from '@sveltejs/kit';
import { get, type Readable } from 'svelte/store';

export const creationPermissions = {
	valkey: 'valkeys.create',
	openSearch: 'opensearches.create',
	postgres: 'postgres.create',
	secret: 'secrets.create',
	config: 'configs.create',
	role: 'iam.roles.create'
} as const;

type CreationPermission = (typeof creationPermissions)[keyof typeof creationPermissions];

export interface ExactCreationTarget {
	teamSlug: string;
	environmentName: string;
	resourceName: string;
	proposedLabels: Label[];
}

export function exactCreationCheck(
	permission: CreationPermission,
	target: ExactCreationTarget | { teamSlug?: string; resourceName: string }
) {
	return { ...target, permission, checkAvailability: false, requireDirectTeamGrant: false };
}

export async function requireExactCreationAccess(
	event: RequestEvent,
	permission: CreationPermission,
	target: ExactCreationTarget
) {
	const result = await new ResourceCreationAccessStore().fetch({
		event,
		policy: 'NetworkOnly',
		variables: { checks: [exactCreationCheck(permission, target)] }
	});
	const status = result.data?.viewerAccess[0];
	if (result.errors?.length || status?.permission !== permission || status.availability !== null) {
		error(503, 'Unable to check creation access. Try again.');
	}
	if (!status.allowed || status.decision !== ViewerAccessDecision.ALLOWED) {
		error(403, 'You do not have permission to create this resource.');
	}
}

export function callerID(
	caller: ResourceCreationAccess$result['me'] | UserInfo$result['me'] | undefined
) {
	return caller && 'id' in caller ? caller.id : undefined;
}

type AccessResult = ResourceCreationAccessStore extends Readable<infer T> ? T : never;

export function loadCreationAvailability(
	event: LoadEvent,
	teamSlug: string | undefined,
	permission: CreationPermission
) {
	return load_ResourceCreationAccess({
		event,
		variables: {
			checks: [
				{
					permission,
					...(teamSlug === undefined ? {} : { teamSlug }),
					checkAvailability: true,
					requireDirectTeamGrant: false
				}
			]
		},
		blocking: true
	});
}

export async function requireCreationAvailability(
	event: LoadEvent,
	teamSlug: string | undefined,
	permission: CreationPermission
) {
	const { ResourceCreationAccess } = await loadCreationAvailability(event, teamSlug, permission);
	const result = get(ResourceCreationAccess);
	const status = result.data?.viewerAccess[0];
	if (result.errors?.length || status?.permission !== permission || status.availability == null) {
		error(503, 'Unable to check creation access. Try refreshing the page.');
	}
	if (!canOpenCreationForm(status.availability)) {
		error(403, 'You do not have permission to create this resource.');
	}
}

function canOpenCreationForm(
	availability: ResourceCreationAccess$result['viewerAccess'][number]['availability']
) {
	return (
		availability === AccessAvailability.AVAILABLE || availability === AccessAvailability.NEEDS_INPUT
	);
}

export function creationPermissionRequirement(
	permission: CreationPermission,
	teamSlug: string | undefined,
	environmentName?: string
) {
	if (permission === creationPermissions.role) {
		return `Requires ${permission} ${teamSlug === undefined ? 'at tenant scope' : 'on this team'}.`;
	}
	return environmentName
		? `Requires ${permission} for this draft in ${environmentName}.`
		: `Requires ${permission} in an eligible environment on this team.`;
}

export function creationDisabledReason(
	result: AccessResult | undefined,
	caller: UserInfo$result['me'] | undefined,
	teamSlug: string | undefined,
	permission: CreationPermission
) {
	if (result?.fetching) return 'Checking creation permissions.';

	const id = callerID(caller);
	const check = result?.variables?.checks[0];
	const status = result?.data?.viewerAccess[0];
	const verified =
		id &&
		callerID(result?.data?.me) === id &&
		check &&
		(check.teamSlug ?? undefined) === teamSlug &&
		check.permission === permission &&
		check.checkAvailability &&
		!result?.errors?.length &&
		status?.permission === permission;

	if (verified && canOpenCreationForm(status.availability)) return undefined;
	if (verified && status.availability === AccessAvailability.UNAVAILABLE) {
		return creationPermissionRequirement(permission, teamSlug);
	}
	return 'Unable to check creation permissions. Refresh to try again.';
}
