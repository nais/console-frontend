import {
	ResourceCreationAccessStore,
	ViewerAccessDecision,
	type ResourceCreationAccess$result
} from '$houdini';
import { getAbortSignal, untrack } from 'svelte';
import {
	callerID,
	creationPermissionRequirement,
	creationPermissions,
	exactCreationCheck,
	type ExactCreationTarget
} from './creationAccess.js';

interface CreationTarget {
	callerID: string | undefined;
	teamSlug?: string;
	resourceName: string;
	environmentName?: string;
	proposedLabels?: ExactCreationTarget['proposedLabels'];
}

export function createAccessCheck(
	permission: Parameters<typeof exactCreationCheck>[0],
	getTarget: () => CreationTarget
) {
	const target = $derived.by(getTarget);
	type Check = {
		target: CreationTarget;
		loading: boolean;
		allowed?: boolean;
		decision?: ResourceCreationAccess$result['viewerAccess'][number]['decision'];
		error?: string;
	};
	let check = $state.raw<Check>();
	const current = $derived(check?.target === target ? check : undefined);
	const errorMessage = 'Unable to check creation access. Try again.';

	async function run(checked: CreationTarget, signal?: AbortSignal) {
		const { callerID: id, proposedLabels, resourceName, teamSlug, environmentName } = checked;
		const input =
			permission === creationPermissions.role
				? { ...(teamSlug === undefined ? {} : { teamSlug }), resourceName }
				: teamSlug && environmentName && proposedLabels
					? { teamSlug, environmentName, resourceName, proposedLabels }
					: undefined;
		if (!id || !resourceName.trim() || !input) {
			check = undefined;
			return;
		}
		const pending = { target: checked, loading: true };
		check = pending;
		try {
			const result = await new ResourceCreationAccessStore().fetch({
				policy: 'NetworkOnly',
				variables: {
					checks: [exactCreationCheck(permission, input)]
				}
			});
			if (signal?.aborted || check !== pending || target !== checked) return;
			if (result.errors?.length) {
				throw new Error(result.errors.map((error) => error.message).join(' '));
			}
			if (callerID(result.data?.me) !== id) {
				throw new Error('Your session has changed. Refresh the page to check access.');
			}
			const status = result.data?.viewerAccess[0];
			if (status?.permission !== permission || status.availability !== null) {
				throw new Error(errorMessage);
			}
			check = { ...pending, loading: false, allowed: status.allowed, decision: status.decision };
		} catch (error) {
			if (signal?.aborted || check !== pending || target !== checked) return;
			check = {
				...pending,
				loading: false,
				error: error instanceof Error ? error.message : errorMessage
			};
		}
	}

	$effect(() => {
		// This deferred check needs the current draft and loaded environment, not just route inputs.
		const checked = target;
		const signal = getAbortSignal();
		untrack(() => void run(checked, signal));
	});

	return {
		get allowed() {
			return current?.allowed === true && current.decision === ViewerAccessDecision.ALLOWED;
		},
		get loading() {
			return current?.loading;
		},
		get error() {
			return current?.error;
		},
		get hint() {
			switch (current?.decision) {
				case ViewerAccessDecision.DENIED:
					return creationPermissionRequirement(
						permission,
						current.target.teamSlug,
						current.target.environmentName
					);
				case ViewerAccessDecision.UNRESOLVED_ATTRIBUTES:
					return 'Access could not be resolved for the selected values.';
			}
		},
		retry: () => run(target)
	};
}
