const LABEL_MAX_LENGTH = 63;

const KEY_CHARSET = /^[a-zA-Z0-9._/-]+$/;
const KEY_CHARSET_MESSAGE =
	'Must consist of letters, numbers, hyphens, underscores, slashes or dots';
const VALUE_CHARSET = /^[a-zA-Z0-9._-]+$/;
const VALUE_CHARSET_MESSAGE = 'Must consist of letters, numbers, hyphens, underscores, or dots';
const LABEL_PREFIX_MAX_LENGTH = 253;
const LABEL_PREFIX = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*$/;
const LABEL_NAME = /^[a-zA-Z0-9]([a-zA-Z0-9._-]*[a-zA-Z0-9])?$/;

export interface Label {
	key: string;
	value: string;
}

export interface LabelRow {
	key: string;
	value: string;
}

export function labelKeyError(suffix: string): string {
	const key = suffix.trim();
	if (key.length === 0) {
		return 'Key is required';
	}
	if (key.length > LABEL_MAX_LENGTH) {
		return `Must be at most ${LABEL_MAX_LENGTH} characters`;
	}
	if (!KEY_CHARSET.test(key)) {
		return KEY_CHARSET_MESSAGE;
	}
	return '';
}

export function labelValueError(value: string): string {
	const v = value.trim();
	if (v.length === 0) {
		return '';
	}
	if (v.length > LABEL_MAX_LENGTH) {
		return `Must be at most ${LABEL_MAX_LENGTH} characters`;
	}
	if (!VALUE_CHARSET.test(v)) {
		return VALUE_CHARSET_MESSAGE;
	}
	return '';
}

function isRowEmpty(row: LabelRow): boolean {
	return row.key.trim() === '' && row.value.trim() === '';
}

export function duplicateLabelKeys(rows: readonly LabelRow[]): Set<string> {
	const seen = new Set<string>();
	const dupes = new Set<string>();
	for (const row of rows) {
		const key = row.key.trim();
		if (!key) {
			continue;
		}
		if (seen.has(key)) {
			dupes.add(key);
		}
		seen.add(key);
	}
	return dupes;
}

export function rowKeyError(row: LabelRow, duplicates: Set<string>): string {
	if (isRowEmpty(row)) {
		return '';
	}
	const key = row.key.trim();
	if (key && duplicates.has(key)) {
		return 'Duplicate key';
	}
	return labelKeyError(row.key);
}

export function rowValueError(row: LabelRow): string {
	if (isRowEmpty(row)) {
		return '';
	}
	return labelValueError(row.value);
}

export function labelRowsHaveErrors(rows: readonly LabelRow[]): boolean {
	const duplicates = duplicateLabelKeys(rows);
	return rows.some((row) => rowKeyError(row, duplicates) !== '' || rowValueError(row) !== '');
}

export function rowsFromArrays(keys: string[], values: string[]): LabelRow[] {
	return keys.map((key, i) => ({ key, value: values[i] ?? '' }));
}

export function toLabelInput(rows: readonly LabelRow[]): Label[] {
	return rows
		.map((row) => ({ key: row.key.trim(), value: row.value.trim() }))
		.filter((row) => row.key.length > 0);
}

export function toLabelRows(labels: readonly Label[]): LabelRow[] {
	return labels.map((label) => ({
		key: label.key,
		value: label.value
	}));
}

export interface LabelFacet {
	key: string;
	value: string;
	count: number;
}

export interface LabelFilter {
	key: string;
	value?: string;
}

export function labelFilterKeyError(input: string): string {
	const key = input.trim();
	const separator = key.indexOf('/');
	const name = separator === -1 ? key : key.slice(separator + 1);

	if (separator !== -1) {
		const prefix = key.slice(0, separator);
		if (prefix.length > LABEL_PREFIX_MAX_LENGTH) {
			return `Key prefix must be at most ${LABEL_PREFIX_MAX_LENGTH} characters`;
		}
		if (!LABEL_PREFIX.test(prefix)) return 'Key prefix must be a lowercase DNS subdomain';
	}
	if (!name) return 'Key is required';
	if (name.length > LABEL_MAX_LENGTH)
		return `Key name must be at most ${LABEL_MAX_LENGTH} characters`;
	if (!LABEL_NAME.test(name)) {
		return `${VALUE_CHARSET_MESSAGE}, and start and end with a letter or number`;
	}
	return '';
}

export function labelFilterId({ key, value }: LabelFilter): string {
	return value === undefined ? key : `${key}:${value}`;
}

export function formatLabelFilter({ key, value }: LabelFilter): string {
	return value === undefined ? key : `${key}=${value}`;
}

/**
 * Parse a URL search param value like "key:value,key2:,key3" into LabelFilter objects.
 * "key:" matches an empty value and "key" matches any value. Returns undefined if no
 * filters are present.
 */
export function parseLabelsParam(param: string | null): LabelFilter[] | undefined {
	if (!param) return undefined;
	const parsed = [...new Set(param.split(',').filter(Boolean))]
		.map((entry) => {
			const [key, ...rest] = entry.split(':');
			return { key, value: rest.length ? rest.join(':') : undefined };
		})
		.filter((l) => l.key);
	return parsed.length > 0 ? parsed : undefined;
}
