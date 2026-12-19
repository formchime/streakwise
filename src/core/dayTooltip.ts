import { Cell } from './heatmapModel';
import { DayKey, addDays, dayOfWeek, parseKey } from './dates';
import { StreakRule } from './rules';
import { habitLabel } from './discover';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export interface DayTooltip {
	dateLabel: string;
	habit: string;
	status: string;
	streak: string | null;
	action: string;
}

/** "Wednesday, 21 October 2026" */
export function formatDisplayDay(day: DayKey): string {
	const { year, month, day: d } = parseKey(day);
	return `${WEEKDAYS[dayOfWeek(day)] ?? ''}, ${d} ${MONTHS[month - 1] ?? ''} ${year}`;
}

const isDone = (values: Map<DayKey, number>, day: DayKey, rule: StreakRule): boolean => {
	const v = values.get(day);
	if (v === undefined) return false;
	return rule.min !== null ? v >= rule.min : v > 0;
};

/** Consecutive done days ending on `day`. */
export function streakEndingOn(values: Map<DayKey, number>, day: DayKey, rule: StreakRule): number {
	let n = 0;
	let cursor = day;
	while (isDone(values, cursor, rule)) {
		n++;
		cursor = addDays(cursor, -1);
	}
	return n;
}

function statusOf(cell: Cell, today: DayKey): string {
	if (cell.future) return 'Upcoming';
	if (cell.mark === 'frozen') return 'Missed, covered by a freeze';
	if (cell.mark === 'rest' && (cell.value === null || cell.value <= 0)) return 'Rest day';
	if (cell.value === null) return cell.before ? 'Before tracking started' : 'No entry';
	if (cell.value > 0) return cell.value === 1 ? 'Done' : `Done · ${cell.value}`;
	if (cell.day === today) return 'Not done yet';
	return 'Not done';
}

function streakOf(cell: Cell, values: Map<DayKey, number>, today: DayKey, rule: StreakRule): string | null {
	if (cell.future) return null;
	if (cell.mark === 'rest' && (cell.value === null || cell.value <= 0)) return 'Your streak is safe on a rest day.';
	if (cell.mark === 'frozen') return 'A freeze kept the streak going.';
	if (isDone(values, cell.day, rule)) {
		const n = streakEndingOn(values, cell.day, rule);
		return n === 1 ? 'Started a streak.' : `Day ${n} of a streak.`;
	}
	if (cell.day === today) {
		const prev = streakEndingOn(values, addDays(today, -1), rule);
		if (prev > 0) return `Log today to keep a ${prev}-day streak.`;
		return 'Today is still open.';
	}
	const prev = streakEndingOn(values, addDays(cell.day, -1), rule);
	if (prev > 0) return `Ended a ${prev}-day streak.`;
	return null;
}

/** Structured hover/focus copy for one heatmap day. */
export function dayTooltip(cell: Cell, habit: string, values: Map<DayKey, number>, today: DayKey, rule: StreakRule): DayTooltip {
	const future = cell.future;
	return {
		dateLabel: formatDisplayDay(cell.day),
		habit: habitLabel(habit),
		status: statusOf(cell, today),
		streak: streakOf(cell, values, today, rule),
		action: future ? '' : (cell.day === today ? 'Click to open today\'s daily note' : 'Click to open the daily note'),
	};
}

/** One string for aria-label and the native SVG title fallback. */
export function dayTooltipText(tip: DayTooltip): string {
	const lines = [`${tip.dateLabel}`, `${tip.habit}: ${tip.status}`];
	if (tip.streak) lines.push(tip.streak);
	if (tip.action) lines.push(tip.action);
	return lines.join('\n');
}
