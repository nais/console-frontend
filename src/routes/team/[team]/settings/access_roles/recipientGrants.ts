import {
	AudienceAccessGrantsStore,
	RecipientAccessGrantsStore,
	type AccessGrantAudience$options,
	type RecipientAccessGrants$result
} from '$houdini';
import type { LoadEvent, RequestEvent } from '@sveltejs/kit';

type Recipient = Extract<
	RecipientAccessGrants$result['node'],
	{ __typename: 'User' | 'ServiceAccount' }
>;
type GrantConnection = Recipient['accessGrants'];
type Grant = GrantConnection['edges'][number]['node'];

type GrantSnapshot = {
	revision: string;
	grants: Grant[];
};
export type RecipientGrantSnapshot = GrantSnapshot & { recipientID: string; teamSlug?: string };
export type TeamGrantRecipient =
	| { recipientID: string; audience?: never }
	| { audience: AccessGrantAudience$options; recipientID?: never };

export async function loadRecipientGrants(
	recipientID: string,
	teamSlug?: string,
	event?: LoadEvent | RequestEvent
): Promise<RecipientGrantSnapshot> {
	const snapshot = await loadGrantSnapshot(async (after) => {
		const result = await new RecipientAccessGrantsStore().fetch({
			...(event ? { event } : {}),
			policy: 'NetworkOnly',
			blocking: true,
			variables: {
				recipientID,
				...(teamSlug ? { userFilter: { teamSlug }, serviceAccountFilter: { teamSlug } } : {}),
				...(after ? { after } : {})
			}
		});
		checkGrantErrors(result.errors);
		const recipient = result.data?.node;
		if (
			(recipient?.__typename !== 'User' && recipient?.__typename !== 'ServiceAccount') ||
			recipient.id !== recipientID
		) {
			throw new Error('Unable to load assignments for the selected user or service account.');
		}
		return recipient.accessGrants;
	});
	return { ...snapshot, recipientID, teamSlug };
}

export function loadTeamRecipientGrants(
	recipient: TeamGrantRecipient,
	team: string | undefined,
	event?: LoadEvent | RequestEvent
): Promise<GrantSnapshot> {
	const { recipientID, audience } = recipient;
	if (!audience) return loadRecipientGrants(recipientID, team, event);

	return loadGrantSnapshot(async (after) => {
		const result = await new AudienceAccessGrantsStore().fetch({
			...(event ? { event } : {}),
			policy: 'NetworkOnly',
			blocking: true,
			variables: { ...(team ? { team } : {}), audience, ...(after ? { after } : {}) }
		});
		checkGrantErrors(result.errors);
		if (!result.data?.accessGrants) {
			throw new Error('Unable to load assignments for the selected group.');
		}
		return result.data.accessGrants;
	});
}

function checkGrantErrors(errors?: readonly { message: string }[] | null) {
	if (errors?.length) throw new Error(errors.map(({ message }) => message).join(' '));
}

async function loadGrantSnapshot(
	fetchPage: (after?: string) => Promise<GrantConnection>
): Promise<GrantSnapshot> {
	for (let attempt = 0; attempt < 3; attempt++) {
		let revision: string | undefined;
		let after: string | undefined;
		const grants = new Map<string, Grant>();
		const cursors = new Set<string>();
		while (true) {
			const connection = await fetchPage(after);
			if (!connection.revision) {
				throw new Error(
					'The role assignments did not include a revision. Reload them before saving.'
				);
			}
			if (revision !== undefined && revision !== connection.revision) break;
			revision = connection.revision;
			for (const { node: grant } of connection.edges) grants.set(grant.id, grant);
			if (!connection.pageInfo.hasNextPage) {
				return { revision, grants: [...grants.values()] };
			}
			const cursor = connection.pageInfo.endCursor;
			if (!cursor || cursors.has(cursor)) {
				throw new Error(
					'Unable to read every page of role assignments. Reload them before saving.'
				);
			}
			cursors.add(cursor);
			after = cursor;
		}
	}
	throw new Error('The role assignments keep changing. Reload them before saving.');
}

export function manualGrantSelections(snapshot: GrantSnapshot) {
	return snapshot.grants
		.filter((grant) => !grant.managed)
		.map((grant) => ({
			grantID: grant.id,
			roleID: grant.roleID,
			condition: grant.condition,
			expiresAt: grant.expiresAt
		}));
}
