import {
	loadReconcilerStatus,
	reconcilerStatusOwner,
	type ReconcilerStatusLoad
} from '#lib/reconcilerStatus.js';
import { load_UserInfo } from '$houdini';
import { get } from 'svelte/store';
import type { LayoutLoad } from './$types';

export async function load(event: Parameters<LayoutLoad>[0]) {
	const userInfo = await load_UserInfo({ event, blocking: true });
	const me = get(userInfo.UserInfo).data?.me;
	const isAdmin = me?.__typename === 'User' && me.isAdmin;

	const reconcilerStatus: ReconcilerStatusLoad = { owner: null, confirmed: null, error: null };
	if (isAdmin) {
		const { tenantName } = await event.parent();
		reconcilerStatus.owner = reconcilerStatusOwner(tenantName, me.id);
		try {
			reconcilerStatus.confirmed = await loadReconcilerStatus({ event });
		} catch (error) {
			console.error('Unable to load reconciler status:', error);
			reconcilerStatus.error = 'Unable to load reconciler status. Try refreshing the page.';
		}
	}

	return {
		isAdmin,
		reconcilerStatus,
		...userInfo
	};
}
