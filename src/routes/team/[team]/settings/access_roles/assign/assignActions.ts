import {
	graphql,
	TeamAccessNodeStore,
	TeamAccessPermissionsStore,
	TeamAccessRolesStore
} from '$houdini';
import type { AccessGrantSelectionInput } from '$houdini/graphql/inputs';
import { fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { canManageRole, hasApproval, isManualRole } from '../conditions';
import { grantAudienceLabel, tenantAudienceForRecipientType } from '../grantAudience';
import {
	assignmentCondition,
	assignmentExpiry,
	readRoleAssignment,
	type AssignmentFields
} from '../assignment';
import {
	loadRecipientGrants,
	loadTeamRecipientGrants,
	manualGrantSelections,
	type RecipientGrantSnapshot
} from '../recipientGrants';
import { accessRolesPath } from '../teamGrant';

const mutation = graphql(`
	mutation SetTeamAccessGrants($input: SetAccessGrantsInput!) {
		setAccessGrants(input: $input) {
			audience
			recipient {
				... on User {
					__typename
					id
				}
				... on ServiceAccount {
					__typename
					id
				}
			}
			grants(first: 50) {
				revision
			}
		}
	}
`);

export const actions = {
	default: async (event: RequestEvent<{ team?: string }>) => {
		const teamSlug = event.params.team;
		const data = await event.request.formData();
		const text = (name: string) => {
			const value = data.get(name);
			return typeof value === 'string' ? value : '';
		};
		const texts = (name: string) =>
			data.getAll(name).filter((value): value is string => typeof value === 'string');
		const fields: AssignmentFields = {
			recipientType: text('recipientType'),
			recipientID: text('recipientID'),
			recipient: text('recipient'),
			serviceAccountTeam: text('serviceAccountTeam'),
			expectedRevision: text('expectedRevision'),
			assignments: []
		};
		let grantSnapshot: RecipientGrantSnapshot | undefined;
		const audience = teamSlug ? undefined : tenantAudienceForRecipientType(fields.recipientType);
		const readGrants = async (): Promise<RecipientGrantSnapshot> =>
			audience
				? {
						...(await loadTeamRecipientGrants({ audience }, undefined, event)),
						recipientID: fields.recipientID
					}
				: loadRecipientGrants(fields.recipientID, teamSlug, event);
		const invalid = (status: number, error: string) =>
			fail(status, { ...fields, error, grantSnapshot });
		const changed = (snapshot: RecipientGrantSnapshot) =>
			fail(409, {
				...fields,
				assignments: [],
				expectedRevision: snapshot.revision,
				grantSnapshot: snapshot,
				error:
					'Existing role assignments changed and have been reloaded. Review your new assignments and try again.'
			});
		const roleIDs = texts('roleID');
		if (
			[...data.values()].some((value) => typeof value !== 'string') ||
			(audience
				? fields.recipientID !== audience
				: !['user', 'service-account'].includes(fields.recipientType)) ||
			!fields.recipientID ||
			!roleIDs.length ||
			roleIDs.some((id) => !id.trim()) ||
			!fields.recipient.trim()
		) {
			return invalid(400, 'Choose who to assign the roles to and select at least one role.');
		}
		if (new Set(roleIDs).size !== roleIDs.length)
			return invalid(400, 'Select each role only once.');
		for (const [index, roleID] of roleIDs.entries()) {
			const assignment = readRoleAssignment(data, index, roleID);
			if (!assignment)
				return invalid(400, `Assignment ${index + 1} has incomplete or invalid settings.`);
			fields.assignments.push(assignment);
		}
		if (!fields.expectedRevision) {
			return invalid(400, 'Load the existing assignments before saving.');
		}
		const newGrants: AccessGrantSelectionInput[] = [];
		const now = Date.now();
		for (const [index, assignment] of fields.assignments.entries()) {
			const { condition, error: conditionError } = assignmentCondition(assignment);
			const { expiresAt, error: expiryError } = assignmentExpiry(assignment, now);
			const error = conditionError ?? expiryError;
			if (error) return invalid(400, `Assignment ${index + 1}: ${error}`);
			newGrants.push({ roleID: assignment.roleID, condition, expiresAt });
		}

		try {
			const access = await new TeamAccessPermissionsStore().fetch({
				event,
				variables: teamSlug ? { team: teamSlug } : {},
				policy: 'NetworkOnly'
			});
			if (access.errors?.length || !access.data) {
				return invalid(503, 'Unable to check access to assign roles. Try again.');
			}
			if (
				!hasApproval(access.data, 'iam.bindings.read') ||
				(!hasApproval(access.data, 'iam.bindings.manage') &&
					!hasApproval(access.data, 'iam.bindings.manage_admins'))
			) {
				return invalid(403, 'Permission to assign roles has not been approved.');
			}
			const [roles, recipient, team, snapshot] = await Promise.all([
				Promise.all(
					roleIDs.map((id) =>
						new TeamAccessNodeStore().fetch({
							event,
							variables: { id },
							policy: 'NetworkOnly'
						})
					)
				),
				audience
					? undefined
					: new TeamAccessNodeStore().fetch({
							event,
							variables: { id: fields.recipientID },
							policy: 'NetworkOnly'
						}),
				teamSlug
					? new TeamAccessRolesStore().fetch({
							event,
							variables: { team: teamSlug },
							policy: 'NetworkOnly'
						})
					: undefined,
				readGrants()
			]);
			grantSnapshot = snapshot;
			if (snapshot.revision !== fields.expectedRevision) return changed(snapshot);
			const errors = [
				...roles.flatMap((role) => role.errors ?? []),
				...(recipient?.errors ?? []),
				...(team?.errors ?? [])
			];
			if (
				errors.length ||
				roles.some((role) => !role.data) ||
				(!audience && !recipient?.data) ||
				(teamSlug && !team?.data)
			) {
				return invalid(
					400,
					errors.map((error) => error.message).join(' ') || 'Unable to validate this assignment.'
				);
			}
			const selectedRecipient = recipient?.data?.node;
			for (const role of roles) {
				const selectedRole = role.data?.node;
				if (selectedRole?.__typename !== 'AccessRole') {
					return invalid(400, 'Select existing roles.');
				}
				if (!isManualRole(selectedRole, teamSlug)) {
					return invalid(
						400,
						teamSlug
							? 'A selected role cannot be assigned manually to a team.'
							: 'A selected role cannot be assigned at tenant scope.'
					);
				}
				if (!canManageRole(access.data, selectedRole, teamSlug, !!audience)) {
					return invalid(403, 'Permission to assign all selected roles has not been approved.');
				}
			}
			if (
				!audience &&
				(!selectedRecipient ||
					(fields.recipientType === 'user' && selectedRecipient.__typename !== 'User') ||
					(fields.recipientType === 'service-account' &&
						(selectedRecipient.__typename !== 'ServiceAccount' ||
							(!teamSlug && !!selectedRecipient.team))))
			) {
				return invalid(400, 'The selected account does not match the account type.');
			}
			if (
				(audience && fields.recipient !== grantAudienceLabel(audience)) ||
				(selectedRecipient?.__typename === 'User' &&
					selectedRecipient.email.toLowerCase() !== fields.recipient.trim().toLowerCase()) ||
				(selectedRecipient?.__typename === 'ServiceAccount' &&
					`${selectedRecipient.name} (${selectedRecipient.team?.slug ?? 'tenant'})` !==
						fields.recipient)
			) {
				return invalid(400, 'Your selection has changed. Choose who to assign the roles to again.');
			}
			const environments = team?.data?.team.environments.map((env) => env.environment.name) ?? [];
			for (const [index, assignment] of fields.assignments.entries()) {
				if (
					assignment.conditionMode === 'guided' &&
					assignment.environments.some((env) => !environments.includes(env))
				) {
					return invalid(
						400,
						`Assignment ${index + 1}: Select environments belonging to this team.`
					);
				}
			}
			const failedSave = async (message: string, status: number) => {
				grantSnapshot = undefined;
				try {
					const current = await readGrants();
					if (current.revision !== fields.expectedRevision) return changed(current);
					grantSnapshot = current;
					return invalid(status, message);
				} catch (error) {
					fields.assignments = [];
					return invalid(
						503,
						`${message} Unable to reload current assignments: ${error instanceof Error ? error.message : 'try again.'}`
					);
				}
			};
			let result;
			try {
				result = await mutation.mutate(
					{
						input: {
							...(teamSlug ? { teamSlug } : {}),
							...(audience ? { audience } : { recipientID: fields.recipientID }),
							expectedRevision: fields.expectedRevision,
							grants: [...manualGrantSelections(snapshot), ...newGrants]
						}
					},
					{ event }
				);
			} catch (error) {
				return failedSave(
					error instanceof Error ? error.message : 'Unable to save the role assignments.',
					502
				);
			}
			if (result.errors?.length) {
				return failedSave(result.errors.map((error) => error.message).join(' '), 400);
			}
			const saved = result.data?.setAccessGrants;
			if (
				!saved?.grants.revision ||
				(audience
					? saved.audience !== audience || saved.recipient !== null
					: !saved.recipient ||
						!('id' in saved.recipient) ||
						saved.recipient.id !== fields.recipientID)
			) {
				return failedSave('Unable to confirm that the role assignments were saved.', 502);
			}
		} catch (error) {
			return invalid(
				502,
				error instanceof Error ? error.message : 'Unable to assign the roles. Try again.'
			);
		}
		redirect(303, accessRolesPath(teamSlug));
	}
};
