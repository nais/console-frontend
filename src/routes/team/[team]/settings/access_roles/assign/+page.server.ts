import {
	graphql,
	TeamAccessNodeStore,
	TeamAccessPermissionsStore,
	TeamAccessRolesStore
} from '$houdini';
import type { AccessGrantSelectionInput } from '$houdini/graphql/inputs';
import { fail, redirect } from '@sveltejs/kit';
import { grantManagementPermission, hasApproval, isManualTeamRole } from '../conditions';
import {
	assignmentCondition,
	assignmentExpiry,
	assignmentField,
	type AssignmentFields
} from '../assignment';
import {
	loadRecipientGrants,
	manualGrantSelections,
	type RecipientGrantSnapshot
} from '../recipientGrants';
import type { Actions } from './$types';

const mutation = graphql(`
	mutation SetTeamAccessGrants($input: SetAccessGrantsInput!) {
		setAccessGrants(input: $input) {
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
				nodes {
					id
					roleID
					condition
					expiresAt
					managed
				}
			}
		}
	}
`);

export const actions = {
	default: async (event) => {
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
		const invalid = (status: number, error: string) =>
			fail(status, { ...fields, error, grantSnapshot });
		const changed = (snapshot: RecipientGrantSnapshot) =>
			fail(409, {
				...fields,
				assignments: [],
				expectedRevision: snapshot.revision,
				grantSnapshot: snapshot,
				error:
					'The recipient grants changed. Current grants have been reloaded. Configure the new assignments again.'
			});
		const roleIDs = texts('roleID');
		if (
			[...data.values()].some((value) => typeof value !== 'string') ||
			!['user', 'service-account'].includes(fields.recipientType) ||
			!fields.recipientID ||
			!roleIDs.length ||
			roleIDs.some((id) => !id.trim()) ||
			!fields.recipient.trim()
		) {
			return invalid(400, 'Select a recipient and at least one role.');
		}
		if (new Set(roleIDs).size !== roleIDs.length)
			return invalid(400, 'Select each role only once.');
		for (const [index, roleID] of roleIDs.entries()) {
			const read = (field: Parameters<typeof assignmentField>[1]) =>
				text(assignmentField(index, field));
			const conditionMode = read('conditionMode');
			const expiryMode = read('expiryMode');
			const keys = texts(assignmentField(index, 'labelKey'));
			const values = texts(assignmentField(index, 'labelValue'));
			if (
				(conditionMode !== 'none' && conditionMode !== 'guided' && conditionMode !== 'advanced') ||
				(expiryMode !== 'never' && expiryMode !== 'at') ||
				data.getAll(assignmentField(index, 'conditionMode')).length !== 1 ||
				data.getAll(assignmentField(index, 'expiryMode')).length !== 1 ||
				keys.length !== values.length
			) {
				return invalid(400, `Assignment ${index + 1} has incomplete or invalid settings.`);
			}
			fields.assignments.push({
				roleID,
				conditionMode,
				environments: texts(assignmentField(index, 'environments')),
				labels: keys.map((key, index) => ({ key, value: values[index] })),
				advancedCondition: read('advancedCondition'),
				expiryMode,
				localExpiry: read('localExpiry'),
				timeZone: read('timeZone')
			});
		}
		if (!fields.expectedRevision) {
			return invalid(400, 'Load the recipient grants before saving.');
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
				variables: { team: event.params.team },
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
				new TeamAccessNodeStore().fetch({
					event,
					variables: { id: fields.recipientID },
					policy: 'NetworkOnly'
				}),
				new TeamAccessRolesStore().fetch({
					event,
					variables: { team: event.params.team },
					policy: 'NetworkOnly'
				}),
				loadRecipientGrants(fields.recipientID, event.params.team, event)
			]);
			grantSnapshot = snapshot;
			if (snapshot.revision !== fields.expectedRevision) return changed(snapshot);
			const errors = [
				...roles.flatMap((role) => role.errors ?? []),
				...(recipient.errors ?? []),
				...(team.errors ?? [])
			];
			if (errors.length || roles.some((role) => !role.data) || !recipient.data || !team.data) {
				return invalid(
					400,
					errors.map((error) => error.message).join(' ') || 'Unable to validate this assignment.'
				);
			}
			const selectedRecipient = recipient.data.node;
			for (const role of roles) {
				const selectedRole = role.data?.node;
				if (selectedRole?.__typename !== 'AccessRole') {
					return invalid(400, 'Select existing roles.');
				}
				if (!isManualTeamRole(selectedRole)) {
					return invalid(400, 'A selected role cannot be assigned manually to a team.');
				}
				if (!hasApproval(access.data, grantManagementPermission(selectedRole))) {
					return invalid(403, 'Permission to assign all selected roles has not been approved.');
				}
			}
			if (
				!selectedRecipient ||
				(fields.recipientType === 'user' && selectedRecipient.__typename !== 'User') ||
				(fields.recipientType === 'service-account' &&
					selectedRecipient.__typename !== 'ServiceAccount')
			) {
				return invalid(400, 'The selected recipient does not match the recipient type.');
			}
			if (
				(selectedRecipient.__typename === 'User' &&
					selectedRecipient.email.toLowerCase() !== fields.recipient.trim().toLowerCase()) ||
				(selectedRecipient.__typename === 'ServiceAccount' &&
					`${selectedRecipient.name} (${selectedRecipient.team?.slug ?? 'tenant'})` !==
						fields.recipient)
			) {
				return invalid(400, 'The recipient has changed. Select the recipient again.');
			}
			const environments = team.data.team.environments.map((env) => env.environment.name);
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
					const current = await loadRecipientGrants(fields.recipientID, event.params.team, event);
					if (current.revision !== fields.expectedRevision) return changed(current);
					grantSnapshot = current;
					return invalid(status, message);
				} catch (error) {
					fields.assignments = [];
					return invalid(
						503,
						`${message} Unable to reload current grants: ${error instanceof Error ? error.message : 'try again.'}`
					);
				}
			};
			let result;
			try {
				result = await mutation.mutate(
					{
						input: {
							teamSlug: event.params.team,
							recipientID: fields.recipientID,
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
				!('id' in saved.recipient) ||
				saved.recipient.id !== fields.recipientID
			) {
				return failedSave('The role assignments did not return the saved recipient grants.', 502);
			}
		} catch (error) {
			return invalid(
				502,
				error instanceof Error ? error.message : 'Unable to assign the roles. Try again.'
			);
		}
		redirect(303, `/team/${encodeURIComponent(event.params.team)}/settings/access_roles`);
	}
} satisfies Actions;
