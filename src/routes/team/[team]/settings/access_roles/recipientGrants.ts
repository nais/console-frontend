import { RecipientAccessGrantsStore, type RecipientAccessGrants$result } from '$houdini';
import type { LoadEvent, RequestEvent } from '@sveltejs/kit';

type Recipient = Extract<
	RecipientAccessGrants$result['node'],
	{ __typename: 'User' | 'ServiceAccount' }
>;
type Grant = Recipient['accessGrants']['nodes'][number];

export type RecipientGrantSnapshot = {
	recipientID: string;
	teamSlug?: string;
	revision: string;
	grants: Grant[];
};

export async function loadRecipientGrants(
	recipientID: string,
	teamSlug?: string,
	event?: LoadEvent | RequestEvent
): Promise<RecipientGrantSnapshot> {
	for (let attempt = 0; attempt < 3; attempt++) {
		let revision: string | undefined;
		let after: string | undefined;
		const grants = new Map<string, Grant>();
		const cursors = new Set<string>();
		while (true) {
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
			if (result.errors?.length) {
				throw new Error(result.errors.map((error) => error.message).join(' '));
			}
			const recipient = result.data?.node;
			if (
				(recipient?.__typename !== 'User' && recipient?.__typename !== 'ServiceAccount') ||
				recipient.id !== recipientID
			) {
				throw new Error('Unable to load grants for the selected recipient.');
			}
			const connection = recipient.accessGrants;
			if (!connection.revision) {
				throw new Error(
					'The recipient grants did not include a revision. Reload them before saving.'
				);
			}
			if (revision !== undefined && revision !== connection.revision) break;
			revision = connection.revision;
			for (const grant of connection.nodes) grants.set(grant.id, grant);
			if (!connection.pageInfo.hasNextPage) {
				return { recipientID, teamSlug, revision, grants: [...grants.values()] };
			}
			const cursor = connection.pageInfo.endCursor;
			if (!cursor || cursors.has(cursor)) {
				throw new Error(
					'Unable to read every page of recipient grants. Reload them before saving.'
				);
			}
			cursors.add(cursor);
			after = cursor;
		}
	}
	throw new Error('The recipient grants keep changing. Reload them before saving.');
}

export function manualGrantSelections(snapshot: RecipientGrantSnapshot) {
	return snapshot.grants
		.filter((grant) => !grant.managed)
		.map((grant) => ({
			grantID: grant.id,
			roleID: grant.roleID,
			condition: grant.condition,
			expiresAt: grant.expiresAt
		}));
}
