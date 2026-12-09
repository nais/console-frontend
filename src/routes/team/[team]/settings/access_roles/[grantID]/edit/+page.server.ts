import { graphql } from '$houdini';
import { error, fail, redirect } from '@sveltejs/kit';
import { assignmentCondition, readRoleAssignment, type RoleAssignment } from '../../assignment';
import { loadRecipientGrants, manualGrantSelections } from '../../recipientGrants';
import { grantPath, loadTeamGrant } from '../../teamGrant';
import { editedExpiry } from '../../grantTerms';
import type { Actions } from './$types';

const mutation = graphql(`
	mutation EditTeamAccessGrant($input: SetAccessGrantsInput!) {
		setAccessGrants(input: $input) {
			audience
			recipient {
				... on User {
					id
				}
				... on ServiceAccount {
					id
				}
			}
			grants(first: 1) {
				revision
			}
		}
	}
`);

export const actions = {
	default: async (event) => {
		const { team, grantID } = event.params;
		const detail = await loadTeamGrant(event, team, grantID);
		if (!detail.canEdit || !detail.role || !detail.recipient) {
			error(403, 'You cannot edit this assignment.');
		}
		const data = await event.request.formData();
		const assignment = readRoleAssignment(data, 0, detail.role.id);
		const expectedRevision = data.get('revision');
		if (
			!assignment ||
			typeof expectedRevision !== 'string' ||
			!expectedRevision ||
			[...data.values()].some((value) => typeof value !== 'string')
		) {
			return fail(400, {
				message: 'The assignment terms are incomplete. Try again.',
				assignment: null as RoleAssignment | null,
				stale: false
			});
		}
		const invalid = (status: number, message: string, stale = false) =>
			fail(status, { message, assignment, stale });
		const changed = () =>
			invalid(409, 'The role assignments changed. Reload this page before trying again.', true);
		const recipientID = detail.recipient.id;
		try {
			const snapshot = await loadRecipientGrants(recipientID, team, event);
			const selections = manualGrantSelections(snapshot);
			const current = selections.find((grant) => grant.grantID === grantID);
			if (snapshot.revision !== expectedRevision || !current || current.roleID !== detail.role.id) {
				return changed();
			}
			if (
				assignment.conditionMode === 'guided' &&
				assignment.environments.some((environment) => !detail.environments.includes(environment))
			) {
				return invalid(400, 'Select environments belonging to this team.');
			}
			const condition = assignmentCondition(assignment);
			const expiry = editedExpiry(assignment, current);
			const validationError = condition.error ?? expiry.error;
			if (validationError) return invalid(400, validationError);

			const result = await mutation.mutate(
				{
					input: {
						teamSlug: team,
						recipientID,
						expectedRevision,
						grants: selections.map((grant) =>
							grant.grantID === grantID
								? { ...grant, condition: condition.condition, expiresAt: expiry.expiresAt }
								: grant
						)
					}
				},
				{ event }
			);
			if (result.errors?.length) {
				const latest = await loadRecipientGrants(recipientID, team, event);
				if (latest.revision !== expectedRevision) return changed();
				return invalid(400, result.errors.map((error) => error.message).join(' '));
			}
			const saved = result.data?.setAccessGrants;
			if (
				!saved?.recipient ||
				!saved.grants.revision ||
				!('id' in saved.recipient) ||
				saved.recipient.id !== recipientID
			) {
				return invalid(
					502,
					'Unable to confirm that the assignment was saved. Reload the page before trying again.',
					true
				);
			}
		} catch {
			return invalid(
				502,
				'Unable to save the assignment. Reload the page before trying again.',
				true
			);
		}
		redirect(303, grantPath(team, grantID));
	}
} satisfies Actions;
