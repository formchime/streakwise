import { DayKey, addDays, daysBetween } from './dates';
import { firstEntryDay } from './rules';

export interface WindowRate {
	done: number;
	elapsed: number;
	pct: number;
}

export interface ProgressSnapshot {
	/** Done days in the last 30 calendar days, counting from the first entry when tracking is newer. */
	last30: WindowRate;
	/** Days with a value above 0, across every recorded day. */
	totalActiveDays: number;
}

const WINDOW = 30;

/**
 * Rolling completion for the last `days` calendar days ending today.
 * Days before the first entry are left out, so a new habit is not scored against empty weeks.
 */
export function windowRate(values: Map<DayKey, number>, today: DayKey, days = WINDOW): WindowRate {
	const first = firstEntryDay(values);
	let start = addDays(today, 1 - days);
	if (first !== null && first > start && first <= today) start = first;
	if (start > today) return { done: 0, elapsed: 0, pct: 0 };
	let done = 0, elapsed = 0;
	for (let day = start; daysBetween(day, today) >= 0; day = addDays(day, 1)) {
		elapsed++;
		if ((values.get(day) ?? 0) > 0) done++;
	}
	return { done, elapsed, pct: elapsed ? Math.round((done / elapsed) * 100) : 0 };
}

/** Count of days with a value above 0, any date. */
export function totalActiveDays(values: Map<DayKey, number>): number {
	let n = 0;
	for (const v of values.values()) if (v > 0) n++;
	return n;
}

export function progressSnapshot(values: Map<DayKey, number>, today: DayKey): ProgressSnapshot {
	return { last30: windowRate(values, today, WINDOW), totalActiveDays: totalActiveDays(values) };
}

/** Quiet summary line, e.g. "Last 30 days 22/30 (73%) · 184 days total". */
export function progressLine(snapshot: ProgressSnapshot): string {
	const { last30, totalActiveDays: total } = snapshot;
	const window = last30.elapsed
		? `Last 30 days ${last30.done}/${last30.elapsed} (${last30.pct}%)`
		: 'Last 30 days —';
	const totalText = `${total} ${total === 1 ? 'day' : 'days'} total`;
	return `${window} · ${totalText}`;
}
