import { graphql, TeamCustomRoleStore } from '$houdini';
import { fail, redirect, type RequestEvent } from '@sveltejs/kit';
import { customRolesPath } from '../teamGrant';
import { changedRoleFields, isScopedCustomRole, readRoleDraft, roleSelection } from './customRoles';

export const actions = {
	default: async (event: RequestEvent<{ team?: string }>) => {
		const team = event.params.team;
		const selection = roleSelection(event.url);
		const list = customRolesPath(team);

		if (selection.mode === 'list') {
			return fail(400, { message: 'Choose a role first.', draft: undefined, original: undefined });
		}

		const form = await event.request.formData();
		const draft = readRoleDraft(form);
		const original = selection.mode === 'edit' ? readRoleDraft(form, 'original-') : undefined;
		const invalid = (status: number, message: string) => fail(status, { message, draft, original });

		if (selection.mode !== 'delete') {
			if (!draft.name) return invalid(400, 'Enter a role name.');
			if (new TextEncoder().encode(draft.name).length > 120) {
				return invalid(400, 'The role name must be no more than 120 bytes.');
			}
			if (!draft.permissions.length) return invalid(400, 'Select at least one permission.');
		}

		if (selection.mode === 'create') {
			const mutation = graphql(`
				mutation CreateTeamCustomRole($input: CreateAccessRoleInput!) {
					createAccessRole(input: $input) {
						role {
							id
						}
					}
				}
			`);
			const result = await mutation.mutate(
				{
					input: {
						...draft,
						permissions: [...draft.permissions],
						...(team ? { teamSlug: team } : {})
					}
				},
				{ event }
			);
			if (result.errors?.length) return invalid(400, result.errors[0].message);
			if (!result.data?.createAccessRole.role.id) return invalid(502, 'Unable to create the role.');
			redirect(303, list);
		}

		const existing = await new TeamCustomRoleStore().fetch({
			event,
			variables: { id: selection.id },
			policy: 'NetworkOnly'
		});
		if (!existing.data && !existing.errors?.length) {
			return invalid(502, 'Unable to verify that this role belongs to the team.');
		}
		const role = existing.data?.node;
		if (
			existing.errors?.length ||
			role?.__typename !== 'AccessRole' ||
			!isScopedCustomRole(role, team)
		) {
			return invalid(404, 'This custom role was not found at this scope.');
		}

		if (selection.mode === 'delete') {
			const mutation = graphql(`
				mutation DeleteTeamCustomRole($input: DeleteAccessRoleInput!) {
					deleteAccessRole(input: $input) {
						deletedID
					}
				}
			`);
			const result = await mutation.mutate({ input: { roleID: role.id } }, { event });
			if (result.errors?.some((error) => error.extensions?.code === 'ROLE_IN_USE')) {
				return invalid(
					409,
					'This role has active assignments. Remove them or wait for them to expire before deleting it.'
				);
			}
			if (result.errors?.length) return invalid(400, result.errors[0].message);
			if (result.data?.deleteAccessRole.deletedID !== role.id) {
				return invalid(502, 'Unable to confirm that the role was deleted.');
			}
			redirect(303, list);
		}

		if (!original?.name) return invalid(400, 'Reload the role before saving.');
		const fields = changedRoleFields(draft, original);
		if (!Object.keys(fields).length) return invalid(400, 'Make a change before saving.');
		const mutation = graphql(`
			mutation UpdateTeamCustomRole($input: UpdateAccessRoleInput!) {
				updateAccessRole(input: $input) {
					role {
						id
					}
				}
			}
		`);
		const result = await mutation.mutate({ input: { roleID: role.id, ...fields } }, { event });
		if (result.errors?.length) return invalid(400, result.errors[0].message);
		if (result.data?.updateAccessRole.role.id !== role.id) {
			return invalid(502, 'Unable to confirm that the role was updated.');
		}
		redirect(303, list);
	}
};
