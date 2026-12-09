import { EditPostgresStore } from '$houdini';
import { flushSync, mount, unmount, type ComponentProps } from 'svelte';
import { readable } from 'svelte/store';
import EditPage from '../../../routes/(console)/team/[team]/[env]/postgres/[postgres]/edit/+page.svelte';

const fixture = vi.hoisted(() => ({ autoExplain: false }));

vi.mock('$app/forms', () => ({ enhance: () => {} }));
vi.mock('$houdini', () => ({
	EditPostgresStore: class {
		subscribe = readable({
			errors: null,
			data: {
				team: {
					environment: {
						environment: {
							availableValues: { postgresExtensions: { values: ['pgcrypto'] } }
						},
						postgres: {
							id: 'pg',
							name: 'database',
							autoExplain: fixture.autoExplain,
							highAvailability: false,
							backupRetentionDays: 7,
							extensions: ['pgcrypto'],
							resources: { cpu: '100m', memory: '512Mi', diskSize: '10Gi' }
						}
					}
				}
			}
		}).subscribe;
	}
}));

let component: ReturnType<typeof EditPage> | undefined;

afterEach(async () => {
	if (component) await unmount(component);
	component = undefined;
	document.body.replaceChildren();
});

function renderPage(autoExplain: boolean, form: ComponentProps<typeof EditPage>['form'] = null) {
	fixture.autoExplain = autoExplain;
	component = mount(EditPage, {
		target: document.body,
		props: {
			data: { EditPostgres: new EditPostgresStore() } as ComponentProps<typeof EditPage>['data'],
			form,
			params: { team: 'test', env: 'dev', postgres: 'database' }
		}
	});
	flushSync();
	const element = document.querySelector<HTMLFormElement>('form');
	const toggle = document.querySelector<HTMLInputElement>('[role="switch"][name="autoExplain"]');
	if (!element || !toggle) throw new Error('Missing Postgres edit form or autoExplain switch.');
	return { element, toggle };
}

test.each([true, false])(
	'initializes autoExplain=%s and submits the actual switch selection',
	(autoExplain) => {
		const { element, toggle } = renderPage(autoExplain);
		expect(toggle.checked).toBe(autoExplain);
		expect(new FormData(element).get('initialAutoExplain')).toBe(String(autoExplain));
		expect(new FormData(element).get('autoExplain')).toBe(autoExplain ? 'on' : null);
		expect(document.querySelector(`label[for="${toggle.id}"]`)?.textContent).toContain(
			'Automatic query plan logging'
		);
		const descriptionId = toggle.getAttribute('aria-describedby');
		expect(descriptionId && document.getElementById(descriptionId)?.textContent).toMatch(
			/Both enabling and\s+disabling require a rolling restart\./
		);

		toggle.click();
		flushSync();
		const submitted = new FormData(element);
		expect(toggle.checked).toBe(!autoExplain);
		expect(submitted.get('autoExplainPresent')).toBe('true');
		expect(submitted.get('autoExplain')).toBe(autoExplain ? null : 'on');
		expect(submitted.get('initialAutoExplain')).toBe(String(autoExplain));
	}
);

test('preserves a failed deactivation instead of reverting to the loaded true value', () => {
	const { element, toggle } = renderPage(true, {
		autoExplain: false,
		initialAutoExplain: true,
		cpu: '0.5',
		memory: '1',
		diskSize: '10',
		highAvailability: true,
		backupRetentionDays: '7',
		extensions: ['pgcrypto'],
		initialExtensions: ['pgcrypto'],
		errors: {},
		error: 'Update failed.'
	});
	expect(toggle.checked).toBe(false);
	expect(document.body.textContent).toContain('Update failed.');
	const submitted = new FormData(element);
	expect(submitted.get('initialAutoExplain')).toBe('true');
	expect(submitted.get('autoExplain')).toBeNull();
	expect(submitted.get('autoExplainPresent')).toBe('true');
	expect(submitted.get('cpu')).toBe('0.5');
});
