import { EditPostgresStore } from '$houdini';
import { flushSync, mount, unmount, type ComponentProps } from 'svelte';
import { readable } from 'svelte/store';
import EditPage from '../../../routes/(console)/team/[team]/[env]/postgres/[postgres]/edit/+page.svelte';

const fixture = vi.hoisted(() => ({ autoExplain: false }));

const warningText =
	'Sensitive data Execution plans may contain sensitive data, including actual parameter values embedded in plan expressions, even when explicit parameter logging is disabled. Only enable this feature if such data is permitted in your application’s logs.';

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
		const warning = document.querySelector('[role="status"]');
		expect(Boolean(warning)).toBe(autoExplain);
		if (autoExplain) {
			expect(warning?.textContent?.replace(/\s+/g, ' ').trim()).toBe(warningText);
			expect(warning?.closest('details')).toBeNull();
		}

		toggle.click();
		flushSync();
		expect(Boolean(document.querySelector('[role="status"]'))).toBe(!autoExplain);
		const cpu = element.querySelector<HTMLInputElement>('[name="cpu"]');
		if (!cpu) throw new Error('Missing CPU input.');
		cpu.value = '0.5';
		cpu.dispatchEvent(new Event('input', { bubbles: true }));
		flushSync();
		expect(Boolean(document.querySelector('[role="status"]'))).toBe(!autoExplain);
		const submitted = new FormData(element);
		expect(toggle.checked).toBe(!autoExplain);
		expect(submitted.get('autoExplainPresent')).toBe('true');
		expect(submitted.get('autoExplain')).toBe(autoExplain ? null : 'on');
		expect(submitted.get('initialAutoExplain')).toBe(String(autoExplain));
		expect(submitted.get('cpu')).toBe('0.5');
	}
);

test.each([true, false])(
	'preserves a failed autoExplain=%s selection and its warning',
	(autoExplain) => {
		const { element, toggle } = renderPage(!autoExplain, {
			autoExplain,
			initialAutoExplain: !autoExplain,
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
		expect(toggle.checked).toBe(autoExplain);
		expect(Boolean(document.querySelector('[role="status"]'))).toBe(autoExplain);
		expect(document.body.textContent).toContain('Update failed.');
		const submitted = new FormData(element);
		expect(submitted.get('initialAutoExplain')).toBe(String(!autoExplain));
		expect(submitted.get('autoExplain')).toBe(autoExplain ? 'on' : null);
		expect(submitted.get('autoExplainPresent')).toBe('true');
		expect(submitted.get('cpu')).toBe('0.5');
	}
);
