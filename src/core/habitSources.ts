import { DailyEntry, DedupedEntries } from './dailyEntries';
import { DayKey } from './dates';
import { readHabit } from './values';

/**
 * Extra places a habit can be recorded, besides frontmatter.
 * Each one is off until the user turns it on, so an existing vault does not change.
 *
 * On one day a habit counts once. The first source that has a value wins
 * (including an explicit 0): frontmatter, then an inline field, then a checked task, then a tag.
 * An unchecked task is not a value, so it does not block a later source and does not mark the day missed.
 */

export type HabitSourceKind = 'checkbox' | 'inline' | 'tag';

export interface HabitMapping {
	source: HabitSourceKind;
	/** Task text, inline key, or tag (with or without #). */
	from: string;
	/** Habit name used in a block or as the default habit. */
	to: string;
}

export interface HabitSourceSettings {
	sourceCheckboxes: boolean;
	sourceInlineFields: boolean;
	sourceTags: boolean;
	/**
	 * One mapping per line: `checkbox | morning run | run`.
	 * Stored as typed so a half-written line survives a settings refresh. Invalid lines are ignored.
	 */
	habitMappingText: string;
}

export const DEFAULT_HABIT_SOURCES: HabitSourceSettings = {
	sourceCheckboxes: false,
	sourceInlineFields: false,
	sourceTags: false,
	habitMappingText: '',
};

const SOURCE_ALIASES: Record<string, HabitSourceKind> = {
	checkbox: 'checkbox',
	checkboxes: 'checkbox',
	task: 'checkbox',
	tasks: 'checkbox',
	inline: 'inline',
	field: 'inline',
	fields: 'inline',
	key: 'inline',
	tag: 'tag',
	tags: 'tag',
};

const MAX_MAPPINGS = 200;

const norm = (s: string) => s.trim().toLowerCase();
const normTag = (s: string) => norm(s).replace(/^#/, '');

function sourceKind(raw: string): HabitSourceKind | null {
	return SOURCE_ALIASES[norm(raw)] ?? null;
}

/** One mapping per line: `checkbox | morning run | run`. Blank lines and lines starting with # are skipped. */
export function parseMappingText(text: string): HabitMapping[] {
	const out: HabitMapping[] = [];
	for (const line of text.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed || trimmed.startsWith('#')) continue;
		const parts = trimmed.split('|').map((p) => p.trim());
		if (parts.length < 3) continue;
		const source = sourceKind(parts[0] ?? '');
		const to = parts[parts.length - 1] ?? '';
		const from = parts.slice(1, -1).join(' | ').trim();
		if (!source || !from || !to) continue;
		out.push({ source, from, to });
		if (out.length >= MAX_MAPPINGS) break;
	}
	return out;
}

export function formatMappingText(mappings: readonly HabitMapping[] | undefined): string {
	if (!mappings?.length) return '';
	return mappings.map((m) => `${m.source} | ${m.from} | ${m.to}`).join('\n');
}

/** Keep well-formed mappings from a hand-edited data.json array. */
export function sanitizeHabitMappings(raw: unknown): HabitMapping[] {
	if (!Array.isArray(raw)) return [];
	const out: HabitMapping[] = [];
	for (const item of raw) {
		if (!item || typeof item !== 'object') continue;
		const rec = item as Record<string, unknown>;
		const source = sourceKind(typeof rec.source === 'string' ? rec.source : '');
		const from = typeof rec.from === 'string' ? rec.from.trim() : '';
		const to = typeof rec.to === 'string' ? rec.to.trim() : '';
		if (!source || !from || !to) continue;
		out.push({ source, from, to });
		if (out.length >= MAX_MAPPINGS) break;
	}
	return out;
}

const MAX_MAPPING_TEXT = 20_000;

/**
 * The mapping box is stored as text. An array (hand-edited data.json) is turned into that text.
 * A string is kept, including lines that do not parse yet.
 */
export function sanitizeMappingText(raw: unknown, fallback: string): string {
	if (typeof raw === 'string') return raw.length > MAX_MAPPING_TEXT ? raw.slice(0, MAX_MAPPING_TEXT) : raw;
	if (Array.isArray(raw)) return formatMappingText(sanitizeHabitMappings(raw));
	return fallback;
}

interface PreparedSources {
	checkboxes: boolean;
	inlineFields: boolean;
	tags: boolean;
	/** `from` tokens a mapping claims, so they no longer match a habit of the same name. */
	checkboxBlocked: Set<string>;
	inlineBlocked: Set<string>;
	tagBlocked: Set<string>;
	checkboxFor: Map<string, Set<string>>;
	inlineFor: Map<string, Set<string>>;
	tagFor: Map<string, Set<string>>;
}

function addAlias(map: Map<string, Set<string>>, habit: string, from: string) {
	const set = map.get(habit);
	if (set) set.add(from);
	else map.set(habit, new Set([from]));
}

function prepareSources(sources: HabitSourceSettings): PreparedSources {
	const prep: PreparedSources = {
		checkboxes: sources.sourceCheckboxes,
		inlineFields: sources.sourceInlineFields,
		tags: sources.sourceTags,
		checkboxBlocked: new Set(),
		inlineBlocked: new Set(),
		tagBlocked: new Set(),
		checkboxFor: new Map(),
		inlineFor: new Map(),
		tagFor: new Map(),
	};
	for (const m of parseMappingText(sources.habitMappingText)) {
		const to = norm(m.to);
		if (!to || !m.from.trim()) continue;
		if (m.source === 'checkbox') {
			const from = norm(m.from);
			prep.checkboxBlocked.add(from);
			addAlias(prep.checkboxFor, to, from);
		} else if (m.source === 'inline') {
			const from = norm(m.from);
			prep.inlineBlocked.add(from);
			addAlias(prep.inlineFor, to, from);
		} else {
			const from = normTag(m.from);
			prep.tagBlocked.add(from);
			addAlias(prep.tagFor, to, from);
		}
	}
	return prep;
}

function taskSet(tasks: readonly string[] | undefined): Set<string> {
	const out = new Set<string>();
	if (!tasks) return out;
	for (const t of tasks) {
		const id = norm(t);
		if (id) out.add(id);
	}
	return out;
}

function fieldMap(fields: readonly { key: string; value: number }[] | undefined): Map<string, number> {
	const out = new Map<string, number>();
	if (!fields) return out;
	for (const f of fields) {
		const id = norm(f.key);
		if (!id || out.has(id)) continue;
		out.set(id, f.value);
	}
	return out;
}

function tagSet(tags: readonly string[] | undefined): Set<string> {
	const out = new Set<string>();
	if (!tags) return out;
	for (const t of tags) {
		const id = normTag(t);
		if (id) out.add(id);
	}
	return out;
}

const EMPTY_SET: ReadonlySet<string> = new Set();
const EMPTY_MAP: ReadonlyMap<string, number> = new Map();

function aliasHit(aliases: Set<string> | undefined, have: ReadonlySet<string>): boolean {
	if (!aliases) return false;
	for (const from of aliases) if (have.has(from)) return true;
	return false;
}

function inlineValue(fields: ReadonlyMap<string, number>, habit: string, prep: PreparedSources): number | null {
	if (!prep.inlineFields || fields.size === 0) return null;
	if (!prep.inlineBlocked.has(habit) && fields.has(habit)) return fields.get(habit) ?? null;
	const aliases = prep.inlineFor.get(habit);
	if (!aliases) return null;
	for (const from of aliases) {
		if (fields.has(from)) return fields.get(from) ?? null;
	}
	return null;
}

function checkboxValue(tasks: ReadonlySet<string>, habit: string, prep: PreparedSources): number | null {
	if (!prep.checkboxes || tasks.size === 0) return null;
	if (aliasHit(prep.checkboxFor.get(habit), tasks)) return 1;
	if (tasks.has(habit) && !prep.checkboxBlocked.has(habit)) return 1;
	return null;
}

function tagValue(tags: ReadonlySet<string>, habit: string, prep: PreparedSources): number | null {
	if (!prep.tags || tags.size === 0) return null;
	const conventional = `habit/${habit}`;
	if (tags.has(conventional) && !prep.tagBlocked.has(conventional)) return 1;
	if (aliasHit(prep.tagFor.get(habit), tags)) return 1;
	return null;
}

function valueFor(
	entry: DailyEntry,
	habit: string,
	prep: PreparedSources,
	tasks: ReadonlySet<string>,
	fields: ReadonlyMap<string, number>,
	tags: ReadonlySet<string>,
): number | null {
	const fromFrontmatter = readHabit(entry.frontmatter, habit);
	if (fromFrontmatter !== null) return fromFrontmatter;
	const low = habit.toLowerCase();
	const inline = inlineValue(fields, low, prep);
	if (inline !== null) return inline;
	const box = checkboxValue(tasks, low, prep);
	if (box !== null) return box;
	return tagValue(tags, low, prep);
}

/** habit -> (day -> value). A day is present only when some enabled source recorded that habit. */
export function habitValues(index: DedupedEntries, habits: string[], sources: HabitSourceSettings): Map<string, Map<DayKey, number>> {
	const prep = prepareSources(sources);
	const data = new Map<string, Map<DayKey, number>>(habits.map((h) => [h, new Map()]));
	for (const [day, entry] of index.byDay) {
		const tasks = prep.checkboxes ? taskSet(entry.checkedTasks) : EMPTY_SET;
		const fields = prep.inlineFields ? fieldMap(entry.inlineFields) : EMPTY_MAP;
		const tags = prep.tags ? tagSet(entry.tags) : EMPTY_SET;
		for (const habit of habits) {
			const v = valueFor(entry, habit, prep, tasks, fields, tags);
			if (v !== null) data.get(habit)?.set(day, v);
		}
	}
	return data;
}

/** Value for one habit on one note, or null when nothing recorded it. 0 is a real value (explicitly not done). */
export function readEntryHabit(entry: DailyEntry, habit: string, sources: HabitSourceSettings): number | null {
	const map = habitValues({ byDay: new Map([[entry.day, entry]]), duplicates: [] }, [habit], sources).get(habit);
	if (!map?.has(entry.day)) return null;
	return map.get(entry.day) ?? null;
}
