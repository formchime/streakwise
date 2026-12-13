import { parseHabitValue } from './values';

/**
 * Task checkboxes and Dataview-style inline fields in a note body.
 * Skipped, so an example does not count: YAML frontmatter, fenced code (including a fence
 * in a blockquote), indented code blocks, and HTML comments.
 * An unchecked task is not returned. A task whose whole text is struck through is not returned.
 */

export interface ParsedBody {
	/** Trimmed text of checked tasks only. `- [ ]` and other marks are omitted. */
	checked: string[];
	/** First value that parses, for each inline key. Later duplicates are ignored. */
	inline: { key: string; value: number }[];
}

const TASK_RE = /^(?:[ \t]*>)*[ \t]*(?:[-*+]|\d+[.)])[ \t]+\[([^\]]*)\][ \t]*(.*)$/;
const WRAPPED_RE = /\[([^[\]\n]+?)::[ \t]*([^\]\n]*)\]|\(([^()\n]+?)::[ \t]*([^)\n]*)\)/g;
/** Dataview full-line key: words, digits, and spaces. `morning run:: 5` is the key "morning run". */
const UNBRACKETED_KEY = /^[\p{L}\p{N}_./-]+(?:[ \t]+[\p{L}\p{N}_./-]+)*$/u;
const WIKILINK_RE = /^\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]$/;

interface ListFrame {
	markerCol: number;
	contentCol: number;
}

function skipFrontmatter(lines: string[]): number {
	let i = 0;
	while (i < lines.length && (lines[i] ?? '').trim() === '') i++;
	if ((lines[i] ?? '').trim() !== '---') return 0;
	i++;
	while (i < lines.length && (lines[i] ?? '').trim() !== '---') i++;
	return Math.min(lines.length, i + 1);
}

/** CommonMark columns: a tab advances to the next multiple of 4. */
function splitIndent(line: string): { col: number; rest: string } {
	let col = 0;
	let i = 0;
	while (i < line.length) {
		const ch = line[i];
		if (ch === ' ') { col++; i++; }
		else if (ch === '\t') { col += 4 - (col % 4); i++; }
		else break;
	}
	return { col, rest: line.slice(i) };
}

function listMarker(rest: string): string | null {
	const m = /^([-*+]|\d+[.)])(?=[ \t]|$)/.exec(rest);
	return m?.[1] ?? null;
}

/** A list marker indented 4 or more spaces is a code block, unless it is nested in an open list. */
function canBeListItem(col: number, stack: readonly ListFrame[]): boolean {
	if (col < 4) return true;
	return stack.some((frame) => col >= frame.contentCol && col < frame.contentCol + 4);
}

function isIndentedCode(line: string, stack: readonly ListFrame[]): boolean {
	const { col, rest } = splitIndent(line);
	const marker = listMarker(rest);
	if (marker && canBeListItem(col, stack)) return false;
	if (stack.length === 0) return col >= 4;
	const top = stack[stack.length - 1];
	return !!top && col >= top.contentCol + 4;
}

function noteListItem(line: string, stack: ListFrame[]) {
	const { col, rest } = splitIndent(line);
	const marker = listMarker(rest);
	while (stack.length > 0 && col < (stack[stack.length - 1]?.contentCol ?? 0)) stack.pop();
	if (!marker || !canBeListItem(col, stack)) return;
	while (stack.length > 0 && col <= (stack[stack.length - 1]?.markerCol ?? -1)) stack.pop();
	stack.push({ markerCol: col, contentCol: col + marker.length + 1 });
}

/** Drop leading blockquote markers so a fence written as `> ``` ` is still a fence. */
function stripBlockquotes(line: string): string {
	let s = line;
	for (;;) {
		const m = /^( {0,3})>( ?)/.exec(s);
		if (!m) break;
		s = s.slice(m[0].length);
	}
	return s;
}

interface FenceMark {
	char: '`' | '~';
	len: number;
}

/**
 * A fence may be indented up to 3 columns. Outside a list that is 3 spaces from the start of the line.
 * Inside a list item the 3 columns are measured from that item's content column, same as indented code.
 * The run of backticks or tildes is the fence length. A shorter line does not close a longer fence.
 */
function fenceMark(line: string, stack: readonly ListFrame[]): FenceMark | null {
	const { col, rest } = splitIndent(line);
	const contentCol = stack.length > 0 ? (stack[stack.length - 1]?.contentCol ?? 0) : 0;
	const base = col >= contentCol ? contentCol : 0;
	if (col - base > 3) return null;
	const token = /^(`{3,}|~{3,})/.exec(rest)?.[1];
	if (!token) return null;
	const ch = token[0];
	if (ch !== '`' && ch !== '~') return null;
	return { char: ch, len: token.length };
}

/** A blockquote line, before the `>` markers are removed. */
function isBlockquoteLine(line: string): boolean {
	return /^( {0,3})>/.test(line);
}

/** True when some later line closes an HTML comment that opened at `from` on `lineIndex`. */
function commentClosesLater(lines: readonly string[], lineIndex: number, from: number): boolean {
	const first = lines[lineIndex] ?? '';
	if (first.indexOf('-->', from) >= 0) return true;
	for (let i = lineIndex + 1; i < lines.length; i++) {
		if ((lines[i] ?? '').includes('-->')) return true;
	}
	return false;
}

/**
 * Remove `<!-- ... -->`. A comment continues onto later lines only when a `-->` actually appears.
 * An unclosed `<!--` hides the rest of that line and nothing after it.
 */
function maskComments(line: string, inComment: boolean, spanLines: boolean): { text: string; inComment: boolean } {
	let out = '';
	let i = 0;
	while (i < line.length) {
		if (inComment) {
			const end = line.indexOf('-->', i);
			if (end < 0) return { text: out, inComment: true };
			inComment = false;
			i = end + 3;
			continue;
		}
		const start = line.indexOf('<!--', i);
		if (start < 0) {
			out += line.slice(i);
			break;
		}
		out += line.slice(i, start);
		const end = line.indexOf('-->', start + 4);
		if (end < 0) return { text: out, inComment: spanLines };
		i = end + 3;
	}
	return { text: out, inComment };
}

function stripTrailingPunct(text: string): string {
	return text.replace(/[.,;:!?…)+]+$/u, '').trim();
}

/**
 * Task text used for habit matching.
 * A fully struck-through task is dropped. A wikilink that is the whole text uses the note name.
 * Trailing punctuation is ignored (`run.` matches `run`).
 */
function cleanTaskText(raw: string): string {
	let text = raw.trim().replace(/(?:\s+#[^\s#]+)+\s*$/u, '').trim();
	text = stripTrailingPunct(text);
	const link = WIKILINK_RE.exec(text);
	if (link?.[1]) {
		const target = link[1].trim();
		const slash = target.lastIndexOf('/');
		text = (slash >= 0 ? target.slice(slash + 1) : target).trim();
	}
	text = stripTrailingPunct(text);
	if (/^~~.+~~$/u.test(text)) return '';
	const pairs: [string, string][] = [['**', '**'], ['__', '__'], ['*', '*'], ['_', '_']];
	for (const [open, close] of pairs) {
		if (text.startsWith(open) && text.endsWith(close) && text.length > open.length + close.length) {
			text = text.slice(open.length, text.length - close.length).trim();
			break;
		}
	}
	return text;
}

/**
 * Inline fields the way Dataview reads them.
 * Bracketed keys may contain spaces: `[morning run:: 5]` and `(run:: true)`.
 * An unbracketed field is the whole line. The key is everything before `::`, spaces included,
 * so `morning run:: 5` is the habit "morning run", not "run".
 * When a line already has a bracketed field, Dataview does not also read a full-line field.
 */
function inlineOnLine(line: string, into: { key: string; raw: string }[]) {
	let wrapped = false;
	WRAPPED_RE.lastIndex = 0;
	line.replace(WRAPPED_RE, (full, bk: string | undefined, bv: string | undefined, pk: string | undefined, pv: string | undefined) => {
		const key = (bk ?? pk ?? '').trim();
		const raw = (bv ?? pv ?? '').trim();
		if (key) {
			into.push({ key, raw });
			wrapped = true;
		}
		return full;
	});
	if (wrapped) return;
	const trimmed = line.trim();
	const sep = trimmed.indexOf('::');
	if (sep <= 0) return;
	const key = trimmed.slice(0, sep).trim().replace(/[ \t]+/g, ' ');
	if (!UNBRACKETED_KEY.test(key)) return;
	into.push({ key, raw: trimmed.slice(sep + 2) });
}

/** Checked tasks and inline fields from markdown. Unchecked tasks are not returned. */
export function parseBodyHabits(markdown: string): ParsedBody {
	const text = markdown.charCodeAt(0) === 0xfeff ? markdown.slice(1) : markdown;
	const lines = text.split(/\r?\n/);
	const start = skipFrontmatter(lines);
	let fence: FenceMark | null = null;
	/** Content column of the list item that opened `fence`, or null when the fence is top-level. */
	let fenceContentCol: number | null = null;
	/** The fence opened on a blockquote line, so it ends when the blockquote ends. */
	let fenceInQuote = false;
	let inComment = false;
	const listStack: ListFrame[] = [];
	const checked: string[] = [];
	const rawInline: { key: string; raw: string }[] = [];
	const closeFence = () => {
		fence = null;
		fenceContentCol = null;
		fenceInQuote = false;
	};
	for (let i = start; i < lines.length; i++) {
		const rawLine = lines[i] ?? '';
		const commentAt = inComment ? -1 : rawLine.indexOf('<!--');
		const spanLines = inComment || (commentAt >= 0 && commentClosesLater(lines, i, commentAt + 4));
		const masked = maskComments(rawLine, inComment, spanLines);
		inComment = masked.inComment;
		const content = stripBlockquotes(masked.text);
		const nonBlank = content.trim() !== '';
		// A fence opened in a list item ends when that item ends: the next non-blank line
		// indented less than the item's content column. A top-level fence runs to the end of the note.
		if (fence !== null && fenceContentCol !== null && nonBlank) {
			const { col } = splitIndent(content);
			if (col < fenceContentCol) closeFence();
		}
		// A fence opened in a blockquote ends when the blockquote ends, including on a blank line
		// or any following line that is not quoted.
		if (fence !== null && fenceInQuote && !isBlockquoteLine(masked.text)) closeFence();
		const marker = fenceMark(content, listStack);
		if (marker) {
			if (fence === null) {
				fence = marker;
				const contentCol = listStack.length > 0 ? (listStack[listStack.length - 1]?.contentCol ?? 0) : 0;
				const { col } = splitIndent(content);
				fenceContentCol = listStack.length > 0 && col >= contentCol ? contentCol : null;
				fenceInQuote = isBlockquoteLine(masked.text);
			} else if (fence.char === marker.char && marker.len >= fence.len) {
				closeFence();
			}
			continue;
		}
		if (fence || !nonBlank) continue;
		if (isIndentedCode(content, listStack)) continue;
		noteListItem(content, listStack);
		const task = TASK_RE.exec(content);
		if (task && (task[1] ?? '').trim().toLowerCase() === 'x') {
			const label = cleanTaskText(task[2] ?? '');
			if (label) checked.push(label);
		}
		inlineOnLine(content, rawInline);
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
