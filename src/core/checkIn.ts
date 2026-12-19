import { DayKey, addDays } from './dates';
import { StreakRule } from './rules';

/**
 * One-click check-in writes the habit into today's daily-note frontmatter.
 * Frontmatter already wins over tasks, inline fields and tags, so a check-in
 * is visible on the heatmap without changing those other sources.
 */

export interface CheckInPlan {
	/** True when today already counts as done under the block's rule. */
	done: boolean;
	/** True when past values are amounts, so checking in should ask for a number. */
	numeric: boolean;
	/** Amount to suggest in the number prompt. */
	suggestedAmount: number;
	/** Frontmatter value written when checking in without a prompt. */
	checkInValue: true | number;
	/** Frontmatter value written when undoing today's check-in. */
	undoValue: false;
	buttonLabel: string;
	ariaLabel: string;
}

const doneOn = (value: number | undefined, rule: StreakRule): boolean => {
	if (value === undefined) return false;
	return rule.min !== null ? value >= rule.min : value > 0;
};

/** True when any recorded value is an amount other than 0 or 1. */
export function habitLooksNumeric(values: Map<DayKey, number>): boolean {
	for (const v of values.values()) {
		if (v !== 0 && v !== 1) return true;
	}
	return false;
}

/** Most recent positive amount on or before `today`, else the rule minimum, else 1. */
export function suggestedAmount(values: Map<DayKey, number>, today: DayKey, rule: StreakRule): number {
	let cursor = today;
	for (let i = 0; i < 3660; i++) {
		const v = values.get(cursor);
		if (v !== undefined && v > 0) return v;
		cursor = addDays(cursor, -1);
	}
	if (rule.min !== null && rule.min > 0) return rule.min;
	return 1;
}

/** Existing frontmatter key that matches `habit` ignoring case, or `habit` itself. */
export function frontmatterKey(frontmatter: Record<string, unknown> | undefined, habit: string): string {
	if (!frontmatter) return habit;
	if (habit in frontmatter) return habit;
	const wanted = habit.toLowerCase();
	for (const key of Object.keys(frontmatter)) {
		if (key.toLowerCase() === wanted) return key;
	}
	return habit;
}

export function planCheckIn(values: Map<DayKey, number>, today: DayKey, rule: StreakRule, habitLabel: string): CheckInPlan {
	const current = values.get(today);
	const done = doneOn(current, rule);
	const numeric = habitLooksNumeric(values) || (rule.min !== null && rule.min !== 1);
	const amount = suggestedAmount(values, today, rule);
	const checkInValue: true | number = numeric ? amount : true;
	if (done) {
		return {
			done, numeric, suggestedAmount: amount, checkInValue, undoValue: false,
			buttonLabel: 'Undo today\'s check-in',
			ariaLabel: `Undo today's check-in for ${habitLabel}`,
		};
	}
	return {
		done, numeric, suggestedAmount: amount, checkInValue, undoValue: false,
		buttonLabel: numeric ? 'Log today' : 'Check in today',
		ariaLabel: numeric ? `Log today's amount for ${habitLabel}` : `Check in ${habitLabel} for today`,
	};
}

/** Parse the amount typed in the log-today prompt. Null when it is not a usable number. */
export function parseCheckInAmount(raw: string): number | null {
	const text = raw.trim().replace(',', '.');
	if (!text) return null;
	const n = Number(text);
	if (!Number.isFinite(n) || n <= 0) return null;
	return n;
}
