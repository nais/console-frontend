import { EditTeamAccessGrantStore } from '$houdini';
import type { AccessGrantSelectionInput } from '$houdini/graphql/inputs';
import { fail, redirect } from '@sveltejs/kit';
import { assignmentCondition, assignmentExpiry, readRoleAssignment } from '../../../assignment';
import { loadGrantDetails } from '../../../grantDetails';
import { editedExpiry } from '../../../grantTerms';
import { loadTeamRecipientGrants, manualGrantSelections } from '../../../recipientGrants';
import {
	editableRole,
	loadRecipientRoleEditor,
	type RecipientRoleDraft
} from '../../../recipientRoleEditor';
import { accessRolesPath } from '../../../teamGrant';
import type { Actions } from './$types';

export const actions = {
	default: async (event) => {
		const { team, recipientID } = event.params;
		const form = await event.request.formData();
		const revision = form.get('revision');
		const roleIDs = form.getAll('roleID');
		const grantIDs = form.getAll('grantID');
		const removed = form.getAll('removeGrantID');
		const reason = form.get('revokeReason');
		const invalid = (status: number, message: string, draft?: RecipientRoleDraft, stale = false) =>
			fail(status, { message, draft, stale });
		const incomplete = () => invalid(400, 'The role settings are incomplete. Try again.');
		const changed = () =>
			invalid(
				409,
				'The recipient’s grants changed. Reload this page before trying again.',
				undefined,
				true
			);

		if (
			typeof revision !== 'string' ||
			!revision ||
			roleIDs.length !== grantIDs.length ||
			[...form.values()].some((value) => typeof value !== 'string')
		) {
			return incomplete();
		}
		const draft: RecipientRoleDraft = {
			entries: [],
			removed: removed.map(String),
			revokeReason: typeof reason === 'string' ? reason.trim() : ''
		};
		const seen = new Set(draft.removed);
		if (seen.size !== draft.removed.length || seen.has('')) return incomplete();
		for (const [index, rawRoleID] of roleIDs.entries()) {
			const roleID = String(rawRoleID);
			const grantID = String(grantIDs[index]);
			const assignment = roleID && readRoleAssignment(form, index, roleID);
			if (!assignment || (grantID && seen.has(grantID))) return incomplete();
			if (grantID) seen.add(grantID);
			draft.entries.push({ grantID, assignment });
		}

		const { target, access, snapshot, details, environments } = await loadRecipientRoleEditor(
			event,
			team,
			recipientID
		);
		if (snapshot.revision !== revision) return changed();
		const isAudience = !!target.audience;
		const current = new Map(snapshot.grants.map((grant) => [grant.id, grant]));
		for (const id of seen) {
			const grant = current.get(id);
			if (!grant || grant.managed || !editableRole(access, details[grant.roleID], isAudience)) {
				return invalid(403, 'You cannot edit or remove one of these grants.');
			}
		}
		if (draft.removed.length && !draft.revokeReason) {
			return invalid(400, 'Enter a reason for removing the selected grants.', draft);
		}
		const newRoleIDs = draft.entries
			.filter(({ grantID, assignment }) => !grantID && !Object.hasOwn(details, assignment.roleID))
			.map(({ assignment }) => assignment.roleID);
		const additional = newRoleIDs.length ? await loadGrantDetails(newRoleIDs, [], event) : null;
		const updates = new Map<string, AccessGrantSelectionInput>();
		const additions: AccessGrantSelectionInput[] = [];
		for (const { grantID, assignment } of draft.entries) {
			const original = current.get(grantID);
			const role = editableRole(
				access,
				details[assignment.roleID] ?? additional?.details[assignment.roleID],
				isAudience
			);
			if (!role || (original && role.id !== original.roleID)) {
				return invalid(403, 'You cannot assign one of the selected roles.', draft);
			}
			if (
				assignment.conditionMode === 'guided' &&
				assignment.environments.some((environment) => !environments.includes(environment))
			) {
				return invalid(400, 'Select environments belonging to this team.', draft);
			}
			const condition = assignmentCondition(assignment);
			const expiry = original ? editedExpiry(assignment, original) : assignmentExpiry(assignment);
			const message = condition.error ?? expiry.error;
			if (message) return invalid(400, `${role.name}: ${message}`, draft);

			const terms = {
				roleID: role.id,
				condition: condition.condition,
				expiresAt: expiry.expiresAt
			};
			if (grantID) updates.set(grantID, { ...terms, grantID });
			else additions.push(terms);
		}
		const removals = new Set(draft.removed);
		const grants = manualGrantSelections(snapshot)
			.filter(({ grantID }) => !removals.has(grantID))
			.map((selection) => updates.get(selection.grantID) ?? selection);
		try {
			const result = await new EditTeamAccessGrantStore().mutate(
				{
					input: {
						teamSlug: team,
						...target,
						expectedRevision: revision,
						grants: [...grants, ...additions],
						...(draft.removed.length ? { revokeReason: draft.revokeReason } : {})
					}
				},
				{ event }
			);
			if (result.errors?.length) {
				const latest = await loadTeamRecipientGrants(target, team, event);
				if (latest.revision !== revision) return changed();
				return invalid(400, result.errors.map(({ message }) => message).join(' '), draft);
			}
			const saved = result.data?.setAccessGrants;
			const matchesRecipient = target.audience
				? saved?.audience === target.audience && saved.recipient === null
				: saved?.audience === null &&
					saved.recipient &&
					'id' in saved.recipient &&
					saved.recipient.id === target.recipientID;
			if (!saved?.grants.revision || !matchesRecipient) {
				return invalid(
					502,
					'Unable to confirm that roles were saved. Reload the page before trying again.',
					undefined,
					true
				);
			}
		} catch {
			return invalid(
				502,
				'Unable to save roles. Reload the page before trying again.',
				undefined,
				true
			);
		}
		redirect(303, accessRolesPath(team));
	}
} satisfies Actions;
