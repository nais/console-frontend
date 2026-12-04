import { EditorView } from '@codemirror/view';
import { mount, tick, unmount } from 'svelte';
import { expect, test } from 'vitest';
import CelConditionEditor from './CelConditionEditor.svelte';

test('clearing the editor submits an empty condition and explicit newlines still work', async () => {
	const form = document.createElement('form');
	document.body.append(form);
	const component = mount(CelConditionEditor, {
		target: form,
		props: { name: 'condition', value: 'x', environments: ['dev'] }
	});
	try {
		await tick();
		const view = EditorView.findFromDOM(form.querySelector<HTMLElement>('.cm-editor')!)!;
		expect(new FormData(form).get('condition')).toBe('x');

		view.dispatch({ changes: { from: 0, to: 1 } });
		await tick();
		expect(view.state.doc.lines).toBe(1);
		expect(new FormData(form).get('condition')).toBe('');

		view.dispatch({ changes: { from: 0, insert: 'true\n&& true' } });
		await tick();
		expect(view.state.doc.lines).toBe(2);
		expect(new FormData(form).get('condition')).toBe('true\n&& true');
	} finally {
		await unmount(component);
		form.remove();
	}
});
