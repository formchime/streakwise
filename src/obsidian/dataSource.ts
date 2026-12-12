import { App, TFile, TFolder } from 'obsidian';
import { parseStrictDate } from './time';
import { DayKey } from '../core/dates';
import { parseDailyNoteDate } from '../core/noteDates';
import { parseBodyHabits } from '../core/bodyHabits';
import { DailyEntry, DedupedEntries, dedupeByDay, matchDailyNote } from '../core/dailyEntries';

export interface DailySource {
	folder: string;
	format: string;
	origin: 'Periodic Notes' | 'Daily notes (core)' | 'Streakwise settings';
}

export interface SourceSettings {
	sourceMode: 'auto' | 'custom';
	customFolder: string;
	customFormat: string;
}

interface DailyOptions { folder?: string; format?: string }

/** Internal plugin APIs are not in the public typings; read them defensively. */
interface AppInternals {
	plugins?: { getPlugin?(id: string): { settings?: { daily?: DailyOptions & { enabled?: boolean } } } | null };
	internalPlugins?: { getPluginById?(id: string): { enabled?: boolean; instance?: { options?: DailyOptions } } | null };
}

const clean = (folder: string | undefined) => (folder ?? '').trim().replace(/^\/+|\/+$/g, '');

/** Where daily notes live: Periodic Notes, then core Daily notes, then our own settings. */
export function resolveDailySource(app: App, s: SourceSettings): DailySource {
	const fallback: DailySource = {
		folder: clean(s.customFolder), format: s.customFormat.trim() || 'YYYY-MM-DD', origin: 'Streakwise settings',
	};
	if (s.sourceMode === 'custom') return fallback;

	const internals = app as unknown as AppInternals;
	const periodic = internals.plugins?.getPlugin?.('periodic-notes')?.settings?.daily;
	if (periodic?.enabled) {
		return { folder: clean(periodic.folder), format: periodic.format || 'YYYY-MM-DD', origin: 'Periodic Notes' };
	}
	const core = internals.internalPlugins?.getPluginById?.('daily-notes');
	if (core?.enabled) {
		const o = core.instance?.options ?? {};
		return { folder: clean(o.folder), format: o.format || 'YYYY-MM-DD', origin: 'Daily notes (core)' };
	}
	return fallback;
}

/** Date of a note from its path inside the daily-notes folder, or null if it is not a daily note. */
export function dailyNoteDate(path: string, source: DailySource): DayKey | null {
	return matchDailyNote(path, source.folder, (text) => {
		return parseStrictDate(text, source.format) ?? parseDailyNoteDate(text, source.format);
	});
}

/**
 * One vault scan shared by every heatmap block (S-10). Invalidated by the plugin on
 * metadata change, create, delete and rename events, and when settings change.
 */
interface BodyCache {
	mtime: number;
	checked: string[];
	inline: { key: string; value: number }[];
}

export class DailyNoteIndex {
	private cached: { key: string; result: DedupedEntries } | null = null;
	/** Parsed task text and inline fields, keyed by path. Tags stay on the metadata cache. */
	private bodyByPath = new Map<string, BodyCache>();
	/** Bumped when a file changes so an in-flight read cannot write stale text back. */
	private bodyEpoch = new Map<string, number>();
	private hydrating: { key: string; promise: Promise<void> } | null = null;

	constructor(private readonly app: App) {}

	invalidate() {
		this.cached = null;
	}

	/** Drop a cached body so the next render reads the file again. */
	forget(path: string) {
		this.bodyEpoch.set(path, (this.bodyEpoch.get(path) ?? 0) + 1);
		this.bodyByPath.delete(path);
		this.cached = null;
	}

	/** True when every current daily note already has a body parse for its mtime. */
	bodiesReady(source: DailySource): boolean {
		for (const file of this.dailyFiles(source)) {
			const prev = this.bodyByPath.get(file.path);
			if (!prev || prev.mtime !== file.stat.mtime) return false;
		}
		return true;
	}

	/**
	 * Read note bodies for checked tasks and inline fields.
	 * Tags are not read here; they come from the metadata cache in {@link get}.
	 * A failed read is cached as empty so a missing file does not retry on every render.
	 */
	hydrate(source: DailySource): Promise<void> {
		const key = `${source.folder}\n${source.format}`;
		if (this.hydrating?.key === key) return this.hydrating.promise;
		const promise = this.hydrateNow(source).finally(() => {
			if (this.hydrating?.promise === promise) this.hydrating = null;
		});
		this.hydrating = { key, promise };
		return promise;
	}

	get(source: DailySource): DedupedEntries {
		const key = `${source.folder}\n${source.format}`;
		if (this.cached?.key === key) return this.cached.result;
		const entries: DailyEntry[] = [];
		for (const file of this.dailyFiles(source)) {
			const day = dailyNoteDate(file.path, source);
			if (!day) continue;
			const cache = this.app.metadataCache.getFileCache(file);
			const body = this.bodyByPath.get(file.path);
			const fresh = body && body.mtime === file.stat.mtime ? body : undefined;
			const tags = cache?.tags?.map((t) => t.tag).filter((t) => t.length > 0);
			entries.push({
				path: file.path,
				day,
				frontmatter: cache?.frontmatter,
				tags: tags?.length ? tags : undefined,
				checkedTasks: fresh?.checked,
				inlineFields: fresh?.inline,
			});
		}
		const result = dedupeByDay(entries);
		this.cached = { key, result };
		return result;
	}

	private dailyFiles(source: DailySource): TFile[] {
		const out: TFile[] = [];
		for (const file of markdownFilesIn(this.app, source.folder)) {
			if (dailyNoteDate(file.path, source)) out.push(file);
		}
		return out;
	}

	private async hydrateNow(source: DailySource): Promise<void> {
		const files = this.dailyFiles(source);
		const seen = new Set<string>();
		const pending: TFile[] = [];
		for (const file of files) {
			seen.add(file.path);
			const prev = this.bodyByPath.get(file.path);
			if (prev && prev.mtime === file.stat.mtime) continue;
			pending.push(file);
		}
		let changed = false;
		for (const path of this.bodyByPath.keys()) {
			if (!seen.has(path)) {
				this.bodyByPath.delete(path);
				changed = true;
			}
		}
		const batch = 32;
		for (let i = 0; i < pending.length; i += batch) {
			const slice = pending.slice(i, i + batch);
			await Promise.all(slice.map(async (file) => {
				const epoch = this.bodyEpoch.get(file.path) ?? 0;
				try {
					const text = await this.app.vault.cachedRead(file);
					if ((this.bodyEpoch.get(file.path) ?? 0) !== epoch) return;
					const parsed = parseBodyHabits(text);
					this.bodyByPath.set(file.path, { mtime: file.stat.mtime, checked: parsed.checked, inline: parsed.inline });
					changed = true;
				} catch {
					if ((this.bodyEpoch.get(file.path) ?? 0) !== epoch) return;
					this.bodyByPath.set(file.path, { mtime: file.stat.mtime, checked: [], inline: [] });
					changed = true;
				}
			}));
		}
		if (changed) this.cached = null;
	}
}

/**
 * Markdown files in the daily-notes folder and its subfolders only (no whole-vault scan).
 * An empty folder setting means the vault root, which is still just that folder tree.
 */
export function markdownFilesIn(app: App, folder: string): TFile[] {
	const start = folder ? app.vault.getAbstractFileByPath(folder) : app.vault.getRoot();
	if (!(start instanceof TFolder)) return [];
	const out: TFile[] = [];
	const stack: TFolder[] = [start];
	let dir: TFolder | undefined;
	while ((dir = stack.pop()) !== undefined) {
		for (const child of dir.children) {
			if (child instanceof TFolder) stack.push(child);
			else if (child instanceof TFile && child.extension === 'md') out.push(child);
		}
	}
	return out;
}

export { isInDailyFolder } from '../core/dailyEntries';
