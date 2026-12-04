import { mount, tick, unmount } from 'svelte';
import { expect, test } from 'vitest';
import CelConditionEditor from './CelConditionEditor.svelte';

test('removes the browser’s placeholder break after the last CEL character is deleted', async () => {
	const form = document.createElement('form');
	document.body.append(form);
	const component = mount(CelConditionEditor, {
		target: form,
		props: { name: 'condition', value: 'x' }
	});
	try {
		await tick();
		const editor = form.querySelector('code[contenteditable="true"]')!;
		// Chromium replaces the last line span with a bare <br> before emitting input.
		editor.replaceChildren(document.createElement('br'));
		editor.dispatchEvent(
			new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' })
		);
		await tick();

		expect(editor.querySelector('br')).toBeNull();
		expect(new FormData(form).get('condition')).toBe('');
	} finally {
		await unmount(component);
		form.remove();
	}
});
