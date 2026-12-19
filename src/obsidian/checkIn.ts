import { App, Notice, TFile, normalizePath } from 'obsidian';
import { frontmatterKey } from '../core/checkIn';
import { formatDailyNoteName } from '../core/noteDates';
import { createDailyNote } from './dailyNote';
import type { DailySource } from './dataSource';

export interface CheckInTarget {
	habit: string;
	day: string;
	existingPath: string | undefined;
	source: DailySource;
	value: boolean | number;
}

/**
 * Write one habit value into a daily note's frontmatter.
 * Creates the note (and its folder) when today has none yet.
 */
export async function writeHabitCheckIn(app: App, target: CheckInTarget): Promise<string> {
	let file: TFile | null = null;
	if (target.existingPath) {
		const found = app.vault.getAbstractFileByPath(target.existingPath);
		if (found instanceof TFile) file = found;
	}
	if (!file) {
		const name = formatDailyNoteName(target.day, target.source.format);
		const path = normalizePath(`${target.source.folder ? target.source.folder + '/' : ''}${name}.md`);
		const existing = app.vault.getAbstractFileByPath(path);
		if (existing instanceof TFile) file = existing;
		else file = await createDailyNote(app, target.day, target.source);
	}
	const cache = app.metadataCache.getFileCache(file);
	const key = frontmatterKey(cache?.frontmatter, target.habit);
	await app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
		fm[key] = target.value;
	});
	return file.path;
}

export async function writeHabitCheckInOrNotice(app: App, target: CheckInTarget): Promise<boolean> {
	try {
		await writeHabitCheckIn(app, target);
		return true;
	} catch (e) {
		new Notice(`Streakwise could not update today's note: ${(e as Error).message}`);
		return false;
	}
}
