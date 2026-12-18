import type { AdminUpdateStsConfiguration$input } from '$houdini';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import StsIssuerEditor from './StsIssuerEditor.svelte';

const { mutate } = vi.hoisted(() => ({
	mutate: vi.fn<(variables: AdminUpdateStsConfiguration$input) => Promise<unknown>>()
}));
vi.mock('$houdini', () => ({ graphql: () => ({ mutate }) }));

let editor: ReturnType<typeof StsIssuerEditor> | undefined;

afterEach(async () => {
	if (editor) await unmount(editor);
	editor = undefined;
	document.body.replaceChildren();
	mutate.mockReset();
});

it('keeps unsaved issuers on failure and uses the returned revision on the next edit', async () => {
	const original = {
		alias: 'identity',
		issuerURL: 'https://identity.example.com/',
		discoveryURL: 'https://oidc.example.com/.well-known/openid-configuration'
	};
	const updated = { ...original, discoveryURL: null };
	mutate
		.mockResolvedValueOnce({ errors: [{ message: 'Save failed' }] })
		.mockResolvedValueOnce({
			data: {
				updateStsConfiguration: {
					configuration: { revision: '2', externalSubjectTokenIssuers: [updated] }
				}
			}
		})
		.mockResolvedValueOnce({
			data: {
				updateStsConfiguration: {
					configuration: { revision: '3', externalSubjectTokenIssuers: [] }
				}
			}
		});
	editor = mount(StsIssuerEditor, {
		target: document.body,
		props: {
			environment: 'dev',
			configuration: { revision: '1', externalSubjectTokenIssuers: [original] }
		}
	});
	flushSync();
	const form = document.querySelector('form')!;
	expect(form.querySelector('button[type="submit"]')).toBeNull();
	const aliasInput = form.querySelector<HTMLInputElement>('input[pattern]')!;
	expect(aliasInput.checkValidity()).toBe(true);
	aliasInput.value = 'invalid alias';
	expect(aliasInput.checkValidity()).toBe(false);
	aliasInput.value = original.alias;
	const label = Array.from(form.querySelectorAll('label')).find((label) =>
		label.textContent?.includes('Discovery URL')
	);
	const input = label?.control as HTMLInputElement;
	expect(input.value).toBe(original.discoveryURL);
	input.value = '';
	input.dispatchEvent(new Event('input', { bubbles: true }));
	flushSync();
	const submit = () => form.dispatchEvent(new SubmitEvent('submit', { cancelable: true }));

	submit();
	await vi.waitFor(() => expect(form.textContent).toContain('Save failed'));
	expect(input.value).toBe('');
	expect(mutate).toHaveBeenNthCalledWith(1, {
		input: { environment: 'dev', revision: '1', externalSubjectTokenIssuers: [updated] }
	});

	submit();
	await vi.waitFor(() => expect(form.textContent).toContain('Issuer settings saved for dev.'));
	expect(form.querySelector('button[type="submit"]')).toBeNull();
	form.querySelector<HTMLButtonElement>('[aria-label="Remove issuer identity"]')!.click();
	flushSync();
	submit();
	expect(mutate).toHaveBeenNthCalledWith(3, {
		input: { environment: 'dev', revision: '2', externalSubjectTokenIssuers: [] }
	});
	await vi.waitFor(() => expect(form.textContent).toContain('Issuer settings saved for dev.'));
});
