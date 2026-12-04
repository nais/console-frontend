import {
	autocompletion,
	closeBrackets,
	closeBracketsKeymap,
	insertBracket,
	insertCompletionText,
	pickedCompletion,
	startCompletion,
	type Completion,
	type CompletionContext,
	type CompletionResult
} from '@codemirror/autocomplete';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { bracketMatching, matchBrackets } from '@codemirror/language';
import { EditorState, StateField, type Text } from '@codemirror/state';
import { Decoration, EditorView, keymap } from '@codemirror/view';
import { scopeToCssClass, toRanges } from 'svelte-highlight/engine';
import cel from 'svelte-highlight/languages/cel';
import { ensureRegistered, registry } from 'svelte-highlight/registry';

ensureRegistered(cel);

function highlightCel(doc: Text) {
	const source = doc.toString();
	const tokens = toRanges(registry.tokenize(source, cel.name).events);
	// The highlighter may split escapes into adjacent ranges of the same scope.
	const literals: typeof tokens = [];
	for (const token of tokens) {
		if (token.scope !== 'string' && token.scope !== 'comment') continue;
		const last = literals.at(-1);
		if (last?.scope === token.scope && last.end === token.start) last.end = token.end;
		else literals.push({ ...token });
	}
	// CodeMirror's plain-text bracket matching should only scan CEL syntax, not literals.
	let masked = source;
	for (const { start, end } of literals) {
		const text = source.slice(start, end);
		const safe = text.replace(/[()[\]{}]/g, ' ');
		if (safe !== text) masked = masked.slice(0, start) + safe + masked.slice(end);
	}
	const decorations = Decoration.set(
		tokens.map(({ start, end, scope }) =>
			Decoration.mark({ class: scopeToCssClass(scope, 'hljs-') }).range(start, end)
		),
		true
	);
	return {
		literals,
		decorations,
		bracketDocument: source === masked ? undefined : EditorState.create({ doc: masked })
	};
}

export const celHighlighting = StateField.define({
	create: (state) => highlightCel(state.doc),
	update: (previous, transaction) =>
		transaction.docChanged ? highlightCel(transaction.newDoc) : previous,
	provide: (field) => EditorView.decorations.from(field, ({ decorations }) => decorations)
});

function applyAndContinue(suffix: '.' | ' '): NonNullable<Completion['apply']> {
	return (view, completion, from, to) => {
		const next = view.state.sliceDoc(to, view.state.doc.lineAt(to).to);
		// Reuse existing punctuation/whitespace when completing in the middle of an expression.
		const existing = (suffix === '.' ? /^\./ : /^[ \t]+/).exec(next)?.[0];
		const indexingLabels = completion.label === 'labels' && /^[ \t]*\[/.test(next);
		const insert = completion.label + (indexingLabels ? '' : (existing ?? suffix));
		view.dispatch({
			...insertCompletionText(
				view.state,
				insert,
				from,
				indexingLabels ? to : to + (existing?.length ?? 0)
			),
			annotations: pickedCompletion.of(completion)
		});
		if (!indexingLabels) startCompletion(view);
	};
}

function applyComparison(...delimiters: string[]): NonNullable<Completion['apply']> {
	return (view, completion, from, to) => {
		const following = view.state.sliceDoc(to);
		const space = /^[ \t]*/.exec(following)?.[0] ?? '';
		const operator = {
			...insertCompletionText(
				view.state,
				completion.label + (space || ' '),
				from,
				to + space.length
			),
			annotations: pickedCompletion.of(completion)
		};
		const remaining = following.trimStart();
		// Preserve an existing right-hand expression; only seed a missing operand.
		if (remaining && !/^[)\]}]/.test(remaining)) {
			view.dispatch(operator);
			return;
		}

		// Use CodeMirror's normal pair insertion so typing a closer steps over it.
		// Dispatch the adjacent edits together; history groups them into one undo.
		const operatorTransaction = view.state.update(operator);
		const transactions = [operatorTransaction];
		let state = operatorTransaction.state;
		for (const delimiter of delimiters) {
			const pair = insertBracket(state, delimiter);
			if (!pair) {
				view.dispatch(operatorTransaction);
				return;
			}
			transactions.push(pair);
			state = pair.state;
		}
		view.dispatch(transactions);
		if (delimiters.at(-1) === '"') startCompletion(view);
	};
}

// Keep these in sync with celResourceV1 in api/internal/auth/iam/cel.go.
const fields: Completion[] = [
	{ label: 'team', detail: 'Team slug' },
	{ label: 'environment', detail: 'Environment name' },
	{ label: 'kind', detail: 'Resource kind' },
	{ label: 'name', detail: 'Resource name' },
	{ label: 'labels', detail: 'Map of resource labels' }
].map((field) => ({ ...field, type: 'property', apply: applyAndContinue(' ') }));

const starters: Completion[] = [
	{
		label: 'resource',
		detail: 'Resource attributes',
		type: 'variable',
		apply: applyAndContinue('.')
	},
	...['true', 'false', 'null'].map((label) => ({ label, type: 'constant' }))
];

const equality = [
	{ label: '==', detail: 'Equals', boost: 2, type: 'keyword' },
	{ label: '!=', detail: 'Does not equal', boost: 1, type: 'keyword' }
];
const comparisons: Completion[] = [
	...equality.map((operator) => ({ ...operator, apply: applyComparison('"') })),
	{ label: 'in', detail: 'Is in a list or map', type: 'keyword', apply: applyComparison('[', '"') }
];
const mapComparisons = equality.map((operator) => ({ ...operator, apply: applyComparison('{') }));

function environmentOptions(environments: readonly string[], quote: string): Completion[] {
	return [...new Set(environments)].map((environment) => {
		const escaped = JSON.stringify(environment).slice(1, -1);
		return {
			label: environment,
			type: 'constant',
			apply: quote === "'" ? escaped.replaceAll("'", "\\'") : escaped
		};
	});
}

export function completeCel(
	context: CompletionContext,
	environments: readonly string[]
): CompletionResult | null {
	const { pos, state } = context;
	if (state.readOnly) return null;
	const literal = state
		.field(celHighlighting)
		.literals.find(({ start, end }) => start < pos && pos <= end);
	if (literal?.scope === 'comment') return null;

	const line = state.doc.lineAt(pos);
	const suffix = state.sliceDoc(pos, line.to);
	if (literal?.scope === 'string' && environments.length && literal.start >= line.from) {
		const quote = /^(["'])[\w.-]*$/.exec(state.sliceDoc(literal.start, pos))?.[1];
		const before = state.sliceDoc(line.from, literal.start);
		const isEnvironmentValue =
			/(?<![\w.])resource\s*\.\s*environment\s*(?:(?:==|!=)\s*|in\s*\[\s*(?:(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\s*,\s*)*)$/.test(
				before
			);
		if (quote && isEnvironmentValue) {
			return {
				from: literal.start + 1,
				to: pos + (/^[\w.-]*/.exec(suffix)?.[0].length ?? 0),
				options: environmentOptions(environments, quote),
				validFor: /^[\w.-]*$/
			};
		}
	}

	if (literal) return null;
	const comparison = /(?<![\w.])resource\s*\.\s*(\w+)[ \t]+([!=<>]{0,2}|in?)$/.exec(
		state.sliceDoc(line.from, pos)
	);
	if (comparison && fields.some(({ label }) => label === comparison[1])) {
		const prefix = comparison[2];
		const from = pos - prefix.length;
		const operator = /^(?:[!=<>]{1,2}|in?\b)/.exec(prefix + suffix)?.[0] ?? prefix;
		return {
			from,
			to: from + operator.length,
			options: comparison[1] === 'labels' ? mapComparisons : comparisons,
			validFor: /^(?:[!=<>]{0,2}|in?)$/
		};
	}

	const property = context.matchBefore(/(?<![\w.])resource\s*\.\s*\w*$/);
	if (property) {
		return {
			from: pos - (/\w*$/.exec(property.text)?.[0].length ?? 0),
			to: pos + (/^\w*/.exec(suffix)?.[0].length ?? 0),
			options: fields,
			validFor: /^\w*$/
		};
	}
	if (context.matchBefore(/\.\s*\w*$/)) return null;
	const word = context.matchBefore(/\w*$/);
	if (!word?.text && !context.explicit) return null;
	return {
		from: word?.from ?? pos,
		to: pos + (/^\w*/.exec(suffix)?.[0].length ?? 0),
		options: starters,
		validFor: /^\w*$/
	};
}

function isEscaped(text: string, index: number) {
	let start = index;
	while (start > 0 && text[start - 1] === '\\') start--;
	return (index - start) % 2 !== 0;
}

function literalBrackets(state: EditorState, pos: number) {
	const literal = state
		.field(celHighlighting)
		.literals.find(({ start, end }) => start < pos && pos <= end);
	if (!literal) return undefined;
	if (literal.scope === 'comment') return { brackets: [] };
	const text = state.sliceDoc(literal.start, literal.end);
	const quote = /^(?:[br]{1,2})?("""|'''|["'])/i.exec(text)?.[1];
	if (!quote) return { brackets: [] };
	const closing = text.length - quote.length;
	const closed =
		closing >= text.indexOf(quote) + quote.length &&
		text.endsWith(quote) &&
		!isEscaped(text, closing);
	// Let the closing quote be skipped when CodeMirror inserted it, but do not
	// pair any other delimiters inside strings or treat an escaped quote as the end.
	if (closed && pos === literal.end) return undefined;
	return { brackets: closed && pos === literal.start + closing ? [quote[0]] : [] };
}

export function celEditing(environments: () => readonly string[]) {
	return [
		celHighlighting,
		EditorState.languageData.of((state, pos) => [
			{ commentTokens: { line: '//' }, closeBrackets: literalBrackets(state, pos) }
		]),
		EditorView.lineWrapping,
		history(),
		closeBrackets(),
		bracketMatching({
			renderMatch: (match, state) => {
				const masked = state.field(celHighlighting).bracketDocument;
				const opening = '([{'.includes(state.sliceDoc(match.start.from, match.start.to));
				const result = masked
					? matchBrackets(masked, opening ? match.start.from : match.start.to, opening ? 1 : -1)
					: match;
				if (!result) return [];
				const mark = Decoration.mark({
					class: result.matched ? 'cm-matchingBracket' : 'cm-nonmatchingBracket'
				});
				return [result.start, ...(result.end ? [result.end] : [])].map(({ from, to }) =>
					mark.range(from, to)
				);
			}
		}),
		autocompletion({
			override: [(context) => completeCel(context, environments())],
			interactionDelay: 0
		}),
		keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...historyKeymap])
	];
}
