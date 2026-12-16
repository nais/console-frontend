import { AdminReconcilerStatusStore } from '$houdini';
import type { LoadEvent } from '@sveltejs/kit';
import { DataSource } from 'houdini/runtime/types';

export interface ConfirmedReconcilerStatus {
	hasErrors: boolean;
	startedAt: number;
	checkedAt: number;
}

export interface ReconcilerStatusLoad {
	owner: string | null;
	confirmed: ConfirmedReconcilerStatus | null;
	error: string | null;
}

export const reconcilerWarningContext = Symbol('reconcilerWarning');

export function reconcilerStatusOwner(tenant: string, userId: string) {
	return JSON.stringify([tenant, userId]);
}

type StatusResult = Awaited<ReturnType<AdminReconcilerStatusStore['fetch']>>;

function readPage(result: StatusResult) {
	if (result.errors?.length) {
		throw new Error(result.errors.map(({ message }) => message).join('; '));
	}

	const connection = result.data?.reconcilers;
	if (
		result.source !== DataSource.Network ||
		result.fetching ||
		result.partial ||
		!connection ||
		!Array.isArray(connection.edges) ||
		typeof connection.pageInfo?.hasNextPage !== 'boolean'
	) {
		throw new Error('Incomplete reconciler status response');
	}
	const { hasNextPage, endCursor } = connection.pageInfo;
	if (hasNextPage && (typeof endCursor !== 'string' || !endCursor)) {
		throw new Error('Missing next cursor for reconciler status');
	}
	let hasErrors = false;
	for (const edge of connection.edges) {
		const count = edge?.node?.errors?.pageInfo?.totalCount;
		if (!Number.isInteger(count) || count < 0) throw new Error('Invalid reconciler error count');
		hasErrors ||= count > 0;
	}
	return { hasErrors, endCursor, nextCursor: hasNextPage ? endCursor : null };
}

export async function loadReconcilerStatus({
	event,
	isCurrent = () => true
}: {
	event?: LoadEvent;
	isCurrent?: () => boolean;
} = {}): Promise<ConfirmedReconcilerStatus | null> {
	const startedAt = Date.now();
	const store = new AdminReconcilerStatusStore();
	store.setup(false);
	const unsubscribe = store.subscribe(() => {});
	try {
		const cursors = new Set<string>();
		let hasErrors = false;
		let after: string | null = null;
		while (isCurrent()) {
			const result = await store.fetch({
				event,
				blocking: true,
				policy: 'NoCache',
				variables: { first: 25, after }
			});
			if (!isCurrent()) return null;
			const page = readPage(result);
			hasErrors ||= page.hasErrors;
			const cursor = page.endCursor;
			if (after !== null && (!cursor || cursors.has(cursor))) {
				throw new Error('Reconciler status pagination did not advance');
			}
			if (!page.nextCursor) return { hasErrors, startedAt, checkedAt: Date.now() };
			after = page.nextCursor;
			cursors.add(after);
		}
		return null;
	} finally {
		unsubscribe();
	}
}
