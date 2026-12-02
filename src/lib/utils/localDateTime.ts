export function browserTimeZone(): string {
	return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

function wallClockParts(ms: number, timeZone: string) {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone,
		hourCycle: 'h23',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit'
	}).formatToParts(new Date(ms));
	const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
	return {
		year: get('year'),
		month: get('month'),
		day: get('day'),
		hour: get('hour') % 24,
		minute: get('minute'),
		second: get('second')
	};
}

function zoneOffsetMs(ms: number, timeZone: string) {
	const p = wallClockParts(ms, timeZone);
	const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
	return wall - Math.floor(ms / 1000) * 1000;
}

/** Formats an instant as a datetime-local value (`YYYY-MM-DDTHH:mm`) in the given zone. */
export function formatLocalInput(date: Date, timeZone = browserTimeZone()): string {
	const p = wallClockParts(date.getTime(), timeZone);
	const pad = (n: number, width = 2) => String(n).padStart(width, '0');
	return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

export type LocalTimeParse = { instant: Date } | { error: 'invalid' | 'nonexistent' };

/**
 * Interprets a datetime-local value in the given IANA zone and returns the absolute instant.
 * Nonexistent times (spring-forward gap) are rejected; ambiguous times (fall-back overlap)
 * resolve deterministically to the first (earlier) occurrence.
 */
export function parseLocalDateTime(value: string, timeZone = browserTimeZone()): LocalTimeParse {
	const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
	if (!match) return { error: 'invalid' };
	const [year, month, day, hour, minute] = match.slice(1).map(Number);
	const wall = Date.UTC(year, month - 1, day, hour, minute);
	if (!Number.isFinite(wall) || new Date(wall).toISOString().slice(0, 16) !== value) {
		return { error: 'invalid' };
	}
	const day24 = 24 * 60 * 60_000;
	const offsets = [wall - day24, wall, wall + day24].map((ms) => zoneOffsetMs(ms, timeZone));
	const candidates = offsets
		.map((offset) => wall - offset)
		.filter((ms, index, all) => all.indexOf(ms) === index)
		.filter((ms) => formatLocalInput(new Date(ms), timeZone) === value)
		.sort((a, b) => a - b);
	return candidates.length ? { instant: new Date(candidates[0]) } : { error: 'nonexistent' };
}
