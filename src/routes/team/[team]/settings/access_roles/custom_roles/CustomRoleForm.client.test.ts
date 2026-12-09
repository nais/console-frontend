import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, expect, test, vi } from 'vitest';
import CustomRoleForm from './CustomRoleForm.svelte';

vi.mock('$app/forms', () => ({ enhance: () => ({ destroy() {} }) }));
const fetchAccess = vi.hoisted(() => vi.fn());
vi.mock('$houdini', async () => ({
	...(await import('$houdini/graphql/enums')),
	ResourceCreationAccessStore: class {
		fetch = fetchAccess;
	}
}));

const permissions = [
	{ name: 'applications.restart', targetKind: 'Application', description: 'Restart running apps.' },
	{
		name: 'applications.update',
		targetKind: 'Application',
		description: 'Update the container image.'
	},
	{ name: 'jobs.restart', targetKind: 'Job', description: 'Restart running jobs.' }
].map((permission) => ({
	...permission,
	teamScope: true,
	tenantScope: false,
	customRoleAllowed: true
}));

let component: ReturnType<typeof CustomRoleForm>;

afterEach(async () => {
	await unmount(component);
	document.body.replaceChildren();
	fetchAccess.mockReset();
});

function render(props: Partial<Parameters<typeof CustomRoleForm>[1]> = {}) {
	component = mount(CustomRoleForm, {
		target: document.body,
		props: { permissions, form: null, cancelHref: '/custom_roles', ...props }
	});
	return document.querySelector('form')!;
}

function checkbox(name: string) {
	return document.querySelector<HTMLInputElement>(`input[name="permissions"][value="${name}"]`)!;
}

function visiblePermissions() {
	return [...document.querySelectorAll<HTMLInputElement>('input[name="permissions"]')]
		.filter((input) => !input.closest('[hidden]'))
		.map((input) => input.value);
}

function clickButton(label: string) {
	const button = [...document.querySelectorAll('button')].find(
		(button) => button.textContent?.trim() === label
	)!;
	flushSync(() => button.click());
}

function search(value: string) {
	const input = document.querySelector<HTMLInputElement>('input[type="search"]')!;
	flushSync(() => {
		input.value = value;
		input.dispatchEvent(new Event('input', { bubbles: true }));
	});
}

test('filters by resource and search terms without losing permissions outside the current results', () => {
	const form = render();
	search('image application');
	expect(visiblePermissions()).toEqual(['applications.update']);
	flushSync(() => checkbox('applications.update').click());

	search('restart');
	const resource = document.querySelector('select')!;
	flushSync(() => {
		resource.value = 'Job';
		resource.dispatchEvent(new Event('change', { bubbles: true }));
	});
	expect(visiblePermissions()).toEqual(['jobs.restart']);
	flushSync(() => checkbox('jobs.restart').click());
	search('image');
	expect(visiblePermissions()).toEqual([]);
	expect(form.textContent).toContain('No permissions match your filters.');
	expect(new FormData(form).getAll('permissions')).toEqual(['applications.update', 'jobs.restart']);

	clickButton('Review selection');
	expect(visiblePermissions()).toEqual(['applications.update', 'jobs.restart']);
	clickButton('Browse permissions');
	expect(visiblePermissions()).toEqual([]);
	clickButton('Clear filters');
	expect(visiblePermissions()).toEqual([
		'applications.restart',
		'applications.update',
		'jobs.restart'
	]);
});

test('finds application and job permissions when searching for workloads', () => {
	render({
		permissions: [
			...permissions,
			{
				name: 'postgres.restart',
				description: 'Restart a database.',
				targetKind: 'Postgres',
				teamScope: true,
				tenantScope: false,
				customRoleAllowed: true
			}
		]
	});
	search('workload');
	expect(visiblePermissions()).toEqual([
		'applications.restart',
		'applications.update',
		'jobs.restart'
	]);

	search('restart workloads');
	expect(visiblePermissions()).toEqual(['applications.restart', 'jobs.restart']);
});

test.each(['team-a', undefined])(
	'requires an exact approval for a new role at scope %s',
	async (team) => {
		const response = {
			errors: null,
			data: {
				me: { __typename: 'User', id: 'user-1' },
				viewerAccess: [
					{
						permission: 'iam.roles.create',
						allowed: true,
						decision: 'ALLOWED',
						availability: null
					}
				]
			}
		};
		fetchAccess.mockResolvedValueOnce(response);
		const form = render({ createScope: { team, callerID: 'user-1' } });
		const name = form.querySelector<HTMLInputElement>('[name="name"]')!;
		const submit = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
		const setName = (value: string) =>
			flushSync(() => {
				name.value = value;
				name.dispatchEvent(new Event('input', { bubbles: true }));
			});

		expect(submit.disabled).toBe(true);
		setName(' Operators ');
		await tick();
		expect(fetchAccess).toHaveBeenCalledExactlyOnceWith({
			policy: 'NetworkOnly',
			variables: {
				checks: [
					{
						permission: 'iam.roles.create',
						resourceName: 'Operators',
						checkAvailability: false,
						requireDirectTeamGrant: false,
						...(team ? { teamSlug: team } : {})
					}
				]
			}
		});
		expect(submit.disabled).toBe(true);
		flushSync(() => checkbox('applications.restart').click());
		expect(submit.disabled).toBe(false);

		const pending = Promise.withResolvers<typeof response>();
		fetchAccess.mockReturnValueOnce(pending.promise);
		setName('Different role');
		expect(submit.disabled).toBe(true);
		pending.resolve({
			...response,
			data: {
				...response.data,
				viewerAccess: [{ ...response.data.viewerAccess[0], allowed: false, decision: 'DENIED' }]
			}
		});
		await vi.waitFor(() => {
			flushSync();
			expect(submit.disabled).toBe(true);
			expect(form.textContent).toContain(
				`Requires iam.roles.create ${team ? 'on this team' : 'at tenant scope'}.`
			);
		});
	}
);
test('reviews edits from a failed save and can restore a permission no longer in the catalogue', () => {
	const original = {
		name: 'Operators',
		description: '',
		permissions: ['applications.restart', 'legacy.read']
	};
	const form = render({
		role: { ...original, id: 'role', ownerTeamSlug: 'team-a', predefined: false },
		form: {
			message: 'Unable to update the role.',
			original,
			draft: { ...original, permissions: ['applications.restart', 'jobs.restart'] }
		}
	});
	clickButton('Review selection');

	expect(checkbox('legacy.read').checked).toBe(false);
	expect(checkbox('legacy.read').closest('li')?.textContent).toContain('Removed');
	expect(checkbox('jobs.restart').closest('li')?.textContent).toContain('Added');
	flushSync(() => checkbox('legacy.read').click());
	flushSync(() => checkbox('jobs.restart').click());

	expect(visiblePermissions()).toEqual(['applications.restart', 'legacy.read']);
	const values = new FormData(form);
	expect(values.getAll('permissions')).toEqual(original.permissions);
	expect(values.getAll('original-permissions')).toEqual(original.permissions);
});
