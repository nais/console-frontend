import { CompletionContext, insertBracket } from '@codemirror/autocomplete';
import { matchBrackets } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { expect, test } from 'vitest';
import { celEditing, celHighlighting, completeCel } from './celEditor';

function complete(source: string, explicit = false, environments = ['dev', 'prod-gcp']) {
	const pos = source.indexOf('|');
	const state = EditorState.create({ doc: source.replace('|', ''), extensions: celHighlighting });
	return completeCel(new CompletionContext(state, pos, explicit), environments);
}

test('offers only the API resource fields and replaces the whole identifier', () => {
	const result = complete('resource.en|viron');
	expect(result?.options.map(({ label }) => label)).toEqual([
		'team',
		'environment',
		'kind',
		'name',
		'labels'
	]);
	expect(result).toMatchObject({ from: 'resource.'.length, to: 'resource.environ'.length });
	expect(complete('other.|')).toBeNull();
});

test('offers comparison operators after resource fields, including partially typed operators', () => {
	const labels = (source: string) => complete(source)?.options.map(({ label }) => label);
	expect(labels('resource.name |')).toEqual(['==', '!=', 'in']);
	expect(labels('resource.labels |')).toEqual(['==', '!=']);
	expect(complete('resource.name !|= "app"')).toMatchObject({
		from: 'resource.name '.length,
		to: 'resource.name !='.length
	});
	expect(labels('resource.notAField |')).toBeUndefined();
	expect(labels('// resource.name |')).toBeUndefined();
});

test.each(['"', "'"])(
	'suggests team environments inside %s quotes without replacing the quotes',
	(quote) => {
		const before = `resource.environment == ${quote}`;
		const result = complete(`${before}pr|od-old${quote} && true`);
		expect(result?.options.map(({ label }) => label)).toEqual(['dev', 'prod-gcp']);
		expect(result).toMatchObject({ from: before.length, to: before.length + 'prod-old'.length });
	}
);

test('suggests environments as soon as the opening quote is typed, even if it is unclosed', () => {
	expect(complete('resource.environment != "|')?.options).toContainEqual(
		expect.objectContaining({ label: 'dev', apply: 'dev' })
	);
	expect(complete('resource.environment == "|', false, [])).toBeNull();
});

test('escapes the active quote in an environment completion', () => {
	expect(complete("resource.environment == '|", false, ["team's-dev"])?.options[0].apply).toBe(
		"team\\'s-dev"
	);
});

test('offers root suggestions on request but does not interrupt ordinary strings or comments', () => {
	expect(complete('|')).toBeNull();
	expect(complete('|', true)?.options.map(({ label }) => label)).toContain('resource');
	expect(complete('// resource.environment == "|')).toBeNull();
	expect(complete('resource.name == "resource.|"', true)).toBeNull();
});

test.each([
	['(', ')'],
	['[', ']'],
	['{', '}'],
	['"', '"'],
	["'", "'"]
])('pairs %s with %s and skips the paired delimiter when closing', (opening, closing) => {
	const before = EditorState.create({ extensions: celEditing(() => []) });
	const opened = insertBracket(before, opening)!.state;
	expect(opened.doc.toString()).toBe(opening + closing);
	expect(opened.selection.main.head).toBe(1);
	const closed = insertBracket(opened, closing)!.state;
	expect(closed.doc.toString()).toBe(opening + closing);
	expect(closed.selection.main.head).toBe(2);
});

test('matches parentheses around expressions', () => {
	const doc = '(resource.environment == "dev")';
	const state = EditorState.create({ doc, extensions: celEditing(() => []) });
	expect(matchBrackets(state, 0, 1)).toMatchObject({
		matched: true,
		end: { from: doc.length - 1, to: doc.length }
	});
});

test('does not pair opening delimiters or escaped quotes inside strings and comments', () => {
	const editing = celEditing(() => []);
	const doc = 'resource.name == "test\\"';
	const literal = EditorState.create({
		doc,
		selection: { anchor: doc.length - 1 },
		extensions: editing
	});
	expect(insertBracket(literal, '"')).toBeNull();
	expect(insertBracket(literal, '(')).toBeNull();
	const comment = EditorState.create({ doc: '// ', selection: { anchor: 3 }, extensions: editing });
	expect(insertBracket(comment, '[')).toBeNull();
});
