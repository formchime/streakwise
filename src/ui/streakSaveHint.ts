import { DayKey, WeekStart } from '../core/dates';
import { CLASSIC_RULE, StreakRule, computeFlex, unitCount } from '../core/rules';
import { PRODUCT_URL, appendExternalLink } from './proOffer';

/**
 * 0.4.3: a Pro offer at the moment a free daily streak was lost.
 * Shown under a single-habit free heatmap only when the user's own notes show that
 * two freezes a month (a Pro rule) would have kept a clearly longer streak alive.
 * Calculated locally; nothing is sent anywhere. Once closed it never comes back
 * (stored as streakSaveHintDismissed in data.json).
 */

/** The Pro rule the offer is about: two forgiven missed days per calendar month. */
export const STREAK_SAVE_RULE: StreakRule = { ...CLASSIC_RULE, freezesPerMonth: 2 };

/** The saved streak must be at least this long, and this many days longer than the current one. */
export const STREAK_SAVE_MIN_DAYS = 5;
export const STREAK_SAVE_MIN_GAIN = 3;

export interface StreakSaveOffer {
	/** Current daily streak under the free rule. */
	current: number;
	/** What the same notes give with 2 freezes a month. */
	withFreezes: number;
}

/** The two streaks, or null when freezes would not make a real difference. */
export function streakSaveOffer(values: Map<DayKey, number>, today: DayKey, weekStart: WeekStart): StreakSaveOffer | null {
	const classic = computeFlex(values, CLASSIC_RULE, today, weekStart);
	const frozen = computeFlex(values, STREAK_SAVE_RULE, today, weekStart);
	if (classic.unit !== 'day' || frozen.unit !== 'day') return null;
	if (frozen.current < STREAK_SAVE_MIN_DAYS) return null;
	if (frozen.current - classic.current < STREAK_SAVE_MIN_GAIN) return null;
	return { current: classic.current, withFreezes: frozen.current };
}

export interface StreakSaveState {
	isPro: boolean;
	/** Free-only build or Pro not configured: nothing to sell. */
	proSoon: boolean;
	dismissed: boolean;
	/** One habit, the free daily rule, no Pro card and no config errors in this block. */
	plainSingleHabit: boolean;
}

export function shouldShowStreakSave(s: StreakSaveState, offer: StreakSaveOffer | null): offer is StreakSaveOffer {
	return !!offer && !s.isPro && !s.proSoon && !s.dismissed && s.plainSingleHabit;
}

export function streakSaveText(o: StreakSaveOffer): string {
	const now = o.current > 0 ? `is ${unitCount(o.current, 'day')}` : 'ended';
	return `A missed day reset this streak; it ${now}. With 2 freezes a month (Streakwise Pro), your notes give ${unitCount(o.withFreezes, 'day')}.`;
}

interface HintParent {
	createDiv(o?: { cls?: string; text?: string; attr?: Record<string, string> }): HintParent;
	createSpan(o?: { cls?: string; text?: string; attr?: Record<string, string> }): HintParent;
	createEl(tag: 'button' | 'a', o?: { cls?: string; text?: string; attr?: Record<string, string> }): HintParent;
	appendText(t: string): void;
	addEventListener(type: 'click', l: (e: { preventDefault(): void; stopPropagation(): void }) => void): void;
}

/** Draws the line; the caller wires the actions. Theme colours come from styles.css only. */
export function renderStreakSaveHint<T extends HintParent>(
	parent: T,
	offer: StreakSaveOffer,
	actions: { open: () => void; openUrl: (url: string) => void; dismiss: () => void },
	icon?: (el: T, name: string) => void,
): T {
	const line = parent.createDiv({ cls: 'sw-pro-hint sw-streak-save' }) as T;
	line.createSpan({ cls: 'sw-streak-save-text', text: streakSaveText(offer) });
	const open = line.createEl('button', { cls: 'sw-pro-hint-link', text: 'See Streakwise Pro', attr: { type: 'button', 'aria-label': 'See Streakwise Pro. Opens Streakwise settings.' } }) as T;
	open.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); actions.open(); });
	appendExternalLink(line, 'Product page', PRODUCT_URL, actions.openUrl);
	const close = line.createEl('button', { cls: 'clickable-icon sw-pro-hint-close', attr: { type: 'button', 'aria-label': 'Hide this streak tip' } }) as T;
	if (icon) icon(close, 'x');
	close.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); actions.dismiss(); });
	return line;
}
