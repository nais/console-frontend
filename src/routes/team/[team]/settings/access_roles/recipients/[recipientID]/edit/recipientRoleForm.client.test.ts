import { TeamAccessRolesStore, type TeamAccessRoles$result } from '$houdini';
import { AccessGrantScope } from '$houdini/graphql/enums';
import { flushSync, mount, tick, unmount } from 'svelte';
import { writable } from 'svelte/store';
import { afterEach, expect, test, vi } from 'vitest';
import RecipientRoleForm from './RecipientRoleForm.svelte';

vi.mock('$app/forms', () => ({ enhance: () => ({ destroy() {} }) }));
vi.mock('$houdini', () => ({ TeamAccessRolesStore: class {} }));

let component: ReturnType<typeof RecipientRoleForm> | undefined;
afterEach(async () => {
	if (component) await unmount(component);
	component = undefined;
	document.body.replaceChildren();
});

test.each([
	{
		recipient: {
			__typename: 'User',
			id: 'recipient',
			name: 'Ada Example',
			email: 'ada@example.com'
		}
	},
	{
		recipient: { __typename: 'Audience', id: 'TEAM_MEMBERS', name: 'Team members' }
	}
] as const)(
	'edits $recipient.name in one form and keeps managed roles read-only',
	async ({ recipient }) => {
		const editRole: TeamAccessRoles$result['accessRoles']['nodes'][number] = {
			id: 'editor',
			name: 'Valkey editor',
			description: '',
			category: 'RESOURCE_ACCESS',
			grantScopes: [AccessGrantScope.TEAM],
			permissions: [],
			manualGrantAllowed: true
		};
		const viewer = { ...editRole, id: 'viewer', name: 'Viewer' };
		const managed = {
			...editRole,
			id: 'admin',
			name: 'Managed role',
			permissions: ['iam.bindings.manage']
		};
		const grant = { condition: null, expiresAt: null };
		component = mount(RecipientRoleForm, {
			target: document.body,
			props: {
				form: null,
				data: {
					teamSlug: 'example',
					recipient,
					environments: [],
					access: {
						me: { __typename: 'User', id: 'manager' },
						viewerAccess: [
							{
								permission: 'iam.bindings.manage',
								allowed: true,
								decision: 'ALLOWED',
								preview: false
							},
							{
								permission: 'iam.bindings.manage_admins',
								allowed: true,
								decision: 'ALLOWED',
								preview: false
							}
						]
					},
					detailErrors: [],
					details: {
						editor: { __typename: 'AccessRole', ...editRole },
						admin: { __typename: 'AccessRole', ...managed }
					},
					snapshot: {
						revision: 'v1',
						grants: [
							{ ...grant, id: 'editable', roleID: 'editor', managed: false },
							{ ...grant, id: 'read-only', roleID: 'admin', managed: true }
						]
					},
					TeamAccessRoles: Object.assign(
						new TeamAccessRolesStore(),
						writable({
							data: {
								accessRoles: {
									nodes: [editRole, viewer, managed],
									pageInfo: { hasNextPage: false }
								}
							}
						})
					)
				}
			}
		});
		flushSync();
		await tick();
		const form = document.querySelector('form')!;
		const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
		const button = (text: string) =>
			[...form.querySelectorAll('button')].find((candidate) =>
				candidate.textContent?.replaceAll(/\s+/g, ' ').trim().startsWith(text)
			)!;
		expect(form.querySelector('h2')?.textContent).toBe(recipient.name);
		if (recipient.__typename === 'Audience') {
			expect(form.textContent).toContain('Changes apply to everyone in this group');
			expect(form.querySelector('select option[value="admin"]')).toBeNull();
		}
		expect(form.textContent).toContain('Managed role');
		expect(new FormData(form).getAll('grantID')).toEqual(['editable']);
		expect(submit.disabled).toBe(true);

		form.querySelector<HTMLButtonElement>('button[aria-label="Remove Valkey editor"]')!.click();
		await tick();
		expect(submit.disabled).toBe(true);
		const select = form.querySelector('select')!;
		select.value = 'viewer';
		select.dispatchEvent(new Event('change', { bubbles: true }));
		await tick();
		button('Add role').click();
		await tick();
		const reason = form.querySelector<HTMLInputElement>('input[name="revokeReason"]')!;
		reason.value = 'Access changed';
		reason.dispatchEvent(new Event('input', { bubbles: true }));
		await tick();

		expect(submit.disabled).toBe(false);
		const values = new FormData(form);
		expect(values.get('revision')).toBe('v1');
		expect(values.getAll('removeGrantID')).toEqual(['editable']);
		expect(values.getAll('roleID')).toEqual(['viewer']);
		expect(values.getAll('grantID')).toEqual(['']);
		expect(values.get('assignment.0.conditionMode')).toBe('none');
		expect(values.get('revokeReason')).toBe('Access changed');
	}
);
