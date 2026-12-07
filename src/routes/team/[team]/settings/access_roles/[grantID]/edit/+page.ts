import { addPageMeta } from '#lib/utils/pageMeta.js';
import { error } from '@sveltejs/kit';
import { loadRecipientGrants } from '../../recipientGrants';
import { loadTeamGrant } from '../../teamGrant';
import { grantAssignment } from '../../grantTerms';
import type { PageLoad } from './$types';

export const load: PageLoad = async (event) => {
	const { team, grantID } = event.params;
	const detail = await loadTeamGrant(event, team, grantID);
	if (!detail.canEdit || !detail.role || !detail.recipient) {
		error(403, 'You cannot edit this grant.');
	}
	const snapshot = await loadRecipientGrants(detail.recipient.id, team, event).catch(() => {
		error(503, 'Unable to load current grants for this recipient. Try again.');
	});
	const current = snapshot.grants.find((grant) => grant.id === grantID);
	if (!current || current.managed || current.roleID !== detail.role.id) {
		error(409, 'This grant has changed. Go back to its details and try again.');
	}
	return {
		role: detail.role,
		recipient: detail.recipient,
		environments: detail.environments,
		assignment: grantAssignment(current),
		original: current,
		revision: snapshot.revision,
		...(await addPageMeta(event, {
			title: 'Edit grant',
			pageHeaderTitle: 'Edit grant',
			breadcrumbs: [
				{ label: 'Team Settings', href: '/team/[team]/settings' },
				{ label: 'Access Roles', href: '/team/[team]/settings/access_roles' },
				{ label: 'Grant details', href: '/team/[team]/settings/access_roles/[grantID]' }
			]
		}))
	};
};
