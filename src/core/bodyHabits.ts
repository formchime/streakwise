import { parseHabitValue } from './values';

/**
 * Task checkboxes and Dataview-style inline fields in a note body.
 * Frontmatter and fenced code blocks are skipped so they are not read twice
 * and so an example in a code block does not count.
 */

export interface ParsedBody {
	/** Trimmed text of checked tasks only. `- [ ]` and other marks are omitted. */
	checked: string[];
	/** First value that parses, for each inline key. Later duplicates are ignored. */
	inline: { key: string; value: number }[];
}

const TASK_RE = /^(?:[ \t]*>)*[ \t]*(?:[-*+]|\d+[.)])[ \t]+\[([^\]]*)\][ \t]*(.*)$/;
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;
const TOKEN_RE = /(?:^|[\s([])([\p{L}_][\p{L}\p{N}_./-]*)::/gu;
const WRAPPED_RE = /\[([^[\]\n]+?)::[ \t]*([^\]\n]*)\]|\(([^()\n]+?)::[ \t]*([^)\n]*)\)/g;

function skipFrontmatter(lines: string[]): number {
	let i = 0;
	while (i < lines.length && (lines[i] ?? '').trim() === '') i++;
	if ((lines[i] ?? '').trim() !== '---') return 0;
	i++;
	while (i < lines.length && (lines[i] ?? '').trim() !== '---') i++;
	return Math.min(lines.length, i + 1);
}

/** Drop a trailing run of tags (`run #daily` -> `run`) and one wrapping emphasis pair. */
function cleanTaskText(raw: string): string {
	let text = raw.trim().replace(/(?:\s+#[^\s#]+)+\s*$/u, '').trim();
	const pairs: [string, string][] = [['**', '**'], ['__', '__'], ['~~', '~~'], ['*', '*'], ['_', '_']];
	for (const [open, close] of pairs) {
		if (text.startsWith(open) && text.endsWith(close) && text.length > open.length + close.length) {
			text = text.slice(open.length, text.length - close.length).trim();
			break;
		}
	}
	return text;
}

function inlineOnLine(line: string, into: { key: string; raw: string }[]) {
	WRAPPED_RE.lastIndex = 0;
	const rest = line.replace(WRAPPED_RE, (full, bk: string | undefined, bv: string | undefined, pk: string | undefined, pv: string | undefined) => {
		const key = (bk ?? pk ?? '').trim();
		const raw = (bv ?? pv ?? '').trim();
		if (key) into.push({ key, raw });
		return ' '.repeat(full.length);
	});
	TOKEN_RE.lastIndex = 0;
	const hits: { key: string; valueStart: number; index: number }[] = [];
	let m: RegExpExecArray | null;
	while ((m = TOKEN_RE.exec(rest)) !== null) {
		hits.push({ key: m[1] ?? '', valueStart: m.index + m[0].length, index: m.index });
	}
	for (let n = 0; n < hits.length; n++) {
		const hit = hits[n];
		if (!hit?.key) continue;
		const next = hits[n + 1];
		let raw = rest.slice(hit.valueStart, next ? next.index : rest.length).trim();
		raw = raw.replace(/[)\]]+$/u, '').trim();
		into.push({ key: hit.key, raw });
	}
}

/** Checked tasks and inline fields from markdown. Unchecked tasks are not returned. */
export function parseBodyHabits(markdown: string): ParsedBody {
	const text = markdown.charCodeAt(0) === 0xfeff ? markdown.slice(1) : markdown;
	const lines = text.split(/\r?\n/);
	const start = skipFrontmatter(lines);
	let fence: '`' | '~' | null = null;
	const checked: string[] = [];
	const rawInline: { key: string; raw: string }[] = [];
	for (let i = start; i < lines.length; i++) {
		const line = lines[i] ?? '';
		const fenceMatch = FENCE_RE.exec(line);
		const marker = fenceMatch?.[1]?.[0];
		if (marker === '`' || marker === '~') {
			if (fence === null) fence = marker;
			else if (fence === marker) fence = null;
			continue;
		}
		if (fence) continue;
		const task = TASK_RE.exec(line);
		if (task && (task[1] ?? '').trim().toLowerCase() === 'x') {
			const label = cleanTaskText(task[2] ?? '');
			if (label) checked.push(label);
		}
		inlineOnLine(line, rawInline);
	}
	const inline: ParsedBody['inline'] = [];
	const seen = new Set<string>();
	for (const field of rawInline) {
		const id = field.key.trim().toLowerCase();
		if (!id || seen.has(id)) continue;
		const value = parseInlineRaw(field.raw);
		if (value === null) continue;
		seen.add(id);
		inline.push({ key: field.key.trim(), value });
	}
	return { checked, inline };
}

/**
 * The same rules as a frontmatter value. If the rest of the line does not parse
 * (`run:: true today`), the first word is tried (`true`).
 */
function parseInlineRaw(raw: string): number | null {
	const text = raw.trim();
	if (text === '') return null;
	const direct = parseHabitValue(text);
	if (direct !== null) return direct;
	const first = text.split(/\s+/)[0];
	if (!first || first === text) return null;
	return parseHabitValue(first);
}
