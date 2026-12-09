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
		recipient: { __typename: 'Audience', id: 'TEAM_MEMBERS', name: 'Regular team members' }
	}
] as const)(
	'stages additions and removals for $recipient.name and keeps managed grants read-only',
	async ({ recipient }) => {
		const editRole: TeamAccessRoles$result['accessRoles']['edges'][number]['node'] = {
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
					environments: ['dev', 'prod'],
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
							{
								...grant,
								id: 'editable',
								roleID: 'editor',
								managed: false,
								assignmentSource: 'DIRECT'
							},
							{
								...grant,
								id: 'read-only',
								roleID: 'admin',
								managed: true,
								assignmentSource:
									recipient.__typename === 'Audience' ? 'TEAM_MEMBERSHIP' : 'MANAGED'
							}
						]
					},
					TeamAccessRoles: Object.assign(
						new TeamAccessRolesStore(),
						writable({
							data: {
								accessRoles: {
									edges: [editRole, viewer, managed].map((node) => ({ cursor: node.id, node })),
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
		const dialog = () => document.querySelector<HTMLElement>('[role="dialog"][data-state="open"]')!;
		const button = (container: ParentNode, text: string) =>
			[...container.querySelectorAll('button')].find(
				(candidate) => candidate.textContent?.trim() === text
			)!;
		const rowAction = (name: string) =>
			form.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
		function selectValue(field: HTMLSelectElement, value: string) {
			field.value = value;
			field.dispatchEvent(new Event('change', { bubbles: true }));
		}
		expect(form.querySelector('h2')?.textContent).toBe(`Assigned to: ${recipient.name}`);
		if (recipient.__typename === 'Audience') {
			expect(form.textContent).toContain('Changes apply to everyone in this group');
			expect(form.textContent).toContain('From team membership');
		}
		expect(form.textContent).toContain('Manually assigned');
		expect(form.querySelector('table')?.textContent).toContain('Managed role');
		expect(rowAction('Edit Managed role')).toBeNull();
		expect(new FormData(form).getAll('grantID')).toEqual(['editable']);
		expect(submit.disabled).toBe(true);

		rowAction('Edit Valkey editor').click();
		await tick();
		selectValue(dialog().querySelector('select[name="assignment.0.conditionMode"]')!, 'advanced');
		await tick();
		expect(button(dialog(), 'Apply to draft').disabled).toBe(true);
		button(dialog(), 'Cancel').click();
		await tick();
		expect(new FormData(form).get('assignment.0.conditionMode')).toBe('none');
		expect(submit.disabled).toBe(true);

		rowAction('Edit Valkey editor').click();
		await tick();
		selectValue(dialog().querySelector('select[name="assignment.0.conditionMode"]')!, 'guided');
		await tick();
		dialog().querySelector<HTMLInputElement>('input[value="dev"]')!.click();
		await tick();
		button(dialog(), 'Apply to draft').click();
		await tick();
		expect(new FormData(form).getAll('assignment.0.environments')).toEqual(['dev']);
		expect(form.textContent).toContain('1 edited');

		button(form, 'Assign role').click();
		await tick();
		const picker = dialog().querySelector<HTMLInputElement>('input[role="combobox"]')!;
		picker.focus();
		await tick();
		if (recipient.__typename === 'Audience') {
			expect(dialog().querySelector('[role="option"][aria-label="Managed role"]')).toBeNull();
		}
		const option = dialog().querySelector('[role="option"][aria-label="Viewer"]')!;
		for (const type of ['pointerdown', 'pointerup']) {
			option.dispatchEvent(
				new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'mouse' })
			);
		}
		await tick();
		expect(new FormData(form).getAll('roleID')).toEqual(['editor']);
		button(dialog(), 'Add to draft').click();
		await tick();
		expect(new FormData(form).getAll('roleID')).toEqual(['editor', 'viewer']);

		rowAction('Remove assignment for Valkey editor').click();
		await tick();
		expect(form.textContent).toContain('Pending removal');
		expect(submit.disabled).toBe(false);
		rowAction('Undo removal of Valkey editor').click();
		await tick();
		expect(new FormData(form).getAll('grantID')).toEqual(['editable', '']);
		expect(new FormData(form).getAll('assignment.0.environments')).toEqual(['dev']);
		expect(new FormData(form).getAll('removeGrantID')).toEqual([]);
		expect(submit.disabled).toBe(false);

		rowAction('Remove assignment for Valkey editor').click();
		await tick();

		expect(submit.disabled).toBe(false);
		const values = new FormData(form);
		expect(values.get('revision')).toBe('v1');
		expect(values.getAll('removeGrantID')).toEqual(['editable']);
		expect(values.getAll('roleID')).toEqual(['viewer']);
		expect(values.getAll('grantID')).toEqual(['']);
		expect(values.get('assignment.0.conditionMode')).toBe('none');
		expect(values.has('revokeReason')).toBe(false);
	}
);
