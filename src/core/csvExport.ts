import { DayKey } from './dates';
import { StreakRule, computeFlex, isClassicRule, ruleLabel, unitCount } from './rules';
import { progressSnapshot } from './progress';
import { habitLabel } from './discover';

export interface CsvHabit {
	habit: string;
	values: Map<DayKey, number>;
	rule: StreakRule;
}

const csvCell = (value: string): string => {
	if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
	return value;
};

const doneFlag = (value: number, rule: StreakRule): string => {
	const done = rule.min !== null ? value >= rule.min : value > 0;
	return done ? 'true' : 'false';
};

/**
 * Daily rows for every recorded day of the given habits, oldest first.
 * Columns: date, habit, value, done.
 */
export function habitCsv(habits: CsvHabit[]): string {
	const rows = ['date,habit,value,done'];
	const days = new Set<DayKey>();
	for (const h of habits) for (const day of h.values.keys()) days.add(day);
	const ordered = [...days].sort();
	for (const day of ordered) {
		for (const h of habits) {
			if (!h.values.has(day)) continue;
			const value = h.values.get(day) as number;
			rows.push([day, csvCell(h.habit), String(value), doneFlag(value, h.rule)].join(','));
		}
	}
	return rows.join('\n') + '\n';
}

/** Short local summary a yearly review can paste into a note. */
export function habitSummaryMarkdown(habits: CsvHabit[], today: DayKey, weekStart: 0 | 1): string {
	const lines = [`# Streakwise summary · ${today}`, ''];
	for (const h of habits) {
		const flex = computeFlex(h.values, h.rule, today, weekStart);
		const snap = progressSnapshot(h.values, today);
		lines.push(`## ${habitLabel(h.habit)}`);
		lines.push('');
		lines.push(`- Current streak: ${unitCount(flex.current, flex.unit)}`);
		lines.push(`- Longest streak: ${unitCount(flex.longest, flex.unit)}`);
		lines.push(`- Last 30 days: ${snap.last30.done}/${snap.last30.elapsed} (${snap.last30.pct}%)`);
		lines.push(`- Total active days: ${snap.totalActiveDays}`);
		if (!isClassicRule(h.rule)) lines.push(`- Rule: ${ruleLabel(h.rule)}`);
		lines.push('');
	}
	return lines.join('\n');
}
