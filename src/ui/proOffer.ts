/**
 * In-workflow Pro prompts for the sellable build (0.4.5).
 * Checkout stays in settings (region check + consent). These helpers only open that
 * panel, or a static product/bundle page the user clicks. Nothing is fetched here.
 * Price strings and page links sit behind FREE_BUILD so the free-only bundle drops them.
 */
import { addDays, DayKey, isValidKey } from '../core/dates';
import { appendBundleMention } from '../license/consentUi';

/** Product page. The in-plugin Buy button still uses CHECKOUT_URL in settings. */
export const PRODUCT_URL = 'https://formchime.com/streakwise/';

/** Current classic streak lengths that earn one milestone line. */
export const MILESTONES = [7, 30, 100, 365] as const;

/** After a milestone line is closed, no later milestone shows until this many days have passed. */
export const MILESTONE_COOLDOWN_DAYS = 14;

/** Locked view controls on a free year heatmap. They never rewrite the block. */
export const LOCKED_VIEWS = ['month', 'week'] as const;
export type LockedView = (typeof LOCKED_VIEWS)[number];

export type WorkflowPrompt = 'streak-save' | 'milestone' | 'hint' | 'none';

/** Highest milestone at or below the current streak, or null when there is not one yet. */
export function milestoneReached(currentStreakDays: number): number | null {
	if (!Number.isFinite(currentStreakDays)) return null;
	let hit: number | null = null;
	for (const m of MILESTONES) if (currentStreakDays >= m) hit = m;
	return hit;
}

export function milestoneCooldownUntil(today: DayKey): DayKey {
	return addDays(today, MILESTONE_COOLDOWN_DAYS);
}

export interface MilestoneState {
	isPro: boolean;
	/** Free-only build or Pro not configured: nothing to sell. */
	proSoon: boolean;
	/** Highest milestone the user has closed. Same milestone never returns. */
	dismissedMilestone: number;
	/** YYYY-MM-DD. While today is before this day, no milestone line is shown. */
	cooldownUntil: string;
	/** One habit, the free daily rule, no config errors, and no Pro view/habit request. */
	plainSingleHabit: boolean;
	/** A Pro card is already on this block (locked view, rule preview, or an open view chip). */
	proCardShown: boolean;
	hasErrors: boolean;
}

export function shouldShowMilestone(s: MilestoneState, today: DayKey, milestone: number | null): milestone is number {
	if (milestone === null || !(MILESTONES as readonly number[]).includes(milestone)) return false;
	if (s.isPro || s.proSoon || s.proCardShown || s.hasErrors || !s.plainSingleHabit) return false;
	if (milestone <= s.dismissedMilestone) return false;
	if (isValidKey(s.cooldownUntil) && today < s.cooldownUntil) return false;
	return true;
}

/** Names one concrete Pro benefit for this streak. Price stays on the product page and in settings. */
export function milestoneText(milestone: number): string {
	switch (milestone) {
		case 7:
			return '7-day streak. Pro adds a month view of this habit, and 2 freezes a month so one missed day does not reset it.';
		case 30:
			return '30-day streak. Pro keeps it through 2 missed days a month, and can export this year as PNG.';
		case 100:
			return '100-day streak. Pro adds week, month and year-to-date views, and PNG export of this year.';
		case 365:
			return '365-day streak. Pro exports this year as PNG, and can show several habits in one block.';
		default:
			return `${milestone}-day streak. Pro adds month and week views, streak freezes, and PNG export.`;
	}
}

/**
 * One quiet line under a free heatmap. A lost streak beats a milestone, which beats the general hint.
 * The caller passes false for any line that must stay hidden.
 */
export function workflowPrompt(show: { streakSave: boolean; milestone: boolean; hint: boolean }): WorkflowPrompt {
	if (show.streakSave) return 'streak-save';
	if (show.milestone) return 'milestone';
	if (show.hint) return 'hint';
	return 'none';
}

/**
 * The general hint is for before the first milestone. Once a milestone is reached, that line
 * (or its cooldown) is the only quiet prompt, so closing a milestone does not reveal the general hint.
 */
export function showGenericHint(hintEligible: boolean, milestone: number | null): boolean {
	return hintEligible && milestone === null;
}

export interface ViewChipState {
	isPro: boolean;
	proSoon: boolean;
	hasErrors: boolean;
	/** The block already explains a requested Pro view or several habits. */
	lockedCard: boolean;
	singleHabit: boolean;
	/** Effective view after free limits. Chips belong on the free year view. */
	view: string;
}

export function shouldShowViewChips(s: ViewChipState): boolean {
	return !s.isPro && !s.proSoon && !s.hasErrors && !s.lockedCard && s.singleHabit && s.view === 'year';
}

const LOCKED_DETAIL: Record<string, string> = {
	'Month view': 'Month view shows the current month without scrolling the year.',
	'Week view': 'Week view shows this week at a glance.',
	'Quarter view': 'Quarter view shows the current quarter.',
	'Year-to-date view': 'Year-to-date view shows this year up to today.',
	'Multiple habits': 'Several habits can sit side by side in one block.',
};

/** Copy for the card shown when a free block asks for a Pro view or several habits. The free year view still draws. */
export function lockedCardCopy(locked: string[], proSoon: boolean): { title: string; body: string } {
	const what = locked.join(' and ');
	const title = proSoon ? `${what}: planned for Streakwise Pro` : `${what}: part of Streakwise Pro`;
	const detail = locked.map((name) => LOCKED_DETAIL[name] ?? name).join(' ');
	// The price literal sits in the sellable build only, so a free-only bundle never contains it.
	const price = !FREE_BUILD && !proSoon ? 'Streakwise Pro is US$12 once. ' : '';
	return { title, body: `${detail} ${price}The free yearly heatmap of one habit stays available.` };
}

export function viewPreviewCopy(view: LockedView): string {
	const what = view === 'month'
		? 'Month view shows this habit for the current month, without scrolling the year.'
		: 'Week view shows this week at a glance.';
	return `${what} It is part of Streakwise Pro (US$12 once). The year view on this block stays free.`;
}

interface ClickEvent {
	preventDefault(): void;
	stopPropagation(): void;
}

interface LinkHost {
	createEl(tag: 'a' | 'button', o?: { cls?: string; text?: string; attr?: Record<string, string> }): LinkHost;
	createDiv(o?: { cls?: string; text?: string; attr?: Record<string, string> }): LinkHost;
	createSpan(o?: { cls?: string; text?: string; attr?: Record<string, string> }): LinkHost;
	appendText(t: string): void;
	addEventListener(type: 'click', l: (e: ClickEvent) => void): void;
}

/** Static link. Click opens the page the same way Terms and the bundle link do. No request is made by the plugin. */
export function appendExternalLink<T extends LinkHost>(parent: T, text: string, url: string, openUrl: (url: string) => void): T {
	const a = parent.createEl('a', { cls: 'sw-consent-link', text, attr: { href: url, target: '_blank', rel: 'noopener' } }) as T;
	a.createSpan({ cls: 'sw-sr-only', text: ' (opens in new window)' });
	a.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openUrl(url); });
	return a;
}

/** Product page, then the four-plugin bundle sentence. Both are static links. */
export function appendProPageLinks<T extends LinkHost>(parent: T, openUrl: (url: string) => void): T {
	const row = parent.createDiv({ cls: 'sw-pro-links' }) as T;
	appendExternalLink(row, 'Product page', PRODUCT_URL, openUrl);
	row.appendText(' ');
	appendBundleMention(row as unknown as HTMLElement, openUrl);
	return row;
}

export function renderMilestoneHint<T extends LinkHost>(
	parent: T,
	milestone: number,
	actions: { open: () => void; openUrl: (url: string) => void; dismiss: () => void },
	icon?: (el: T, name: string) => void,
): T {
	const line = parent.createDiv({ cls: 'sw-pro-hint sw-milestone' }) as T;
	line.createSpan({ cls: 'sw-streak-save-text', text: milestoneText(milestone) });
	const open = line.createEl('button', {
		cls: 'sw-pro-hint-link',
		text: 'See Streakwise Pro',
		attr: { type: 'button', 'aria-label': 'See Streakwise Pro. Opens Streakwise settings.' },
	}) as T;
	open.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); actions.open(); });
	appendExternalLink(line, 'Product page', PRODUCT_URL, actions.openUrl);
	const close = line.createEl('button', { cls: 'clickable-icon sw-pro-hint-close', attr: { type: 'button', 'aria-label': 'Hide this streak milestone' } }) as T;
	if (icon) icon(close, 'x');
	close.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); actions.dismiss(); });
	return line;
}

export function renderViewChips<T extends LinkHost>(
	parent: T,
	selected: LockedView | null,
	onSelect: (view: LockedView | null) => void,
): T {
	const row = parent.createDiv({ cls: 'sw-view-chips', attr: { role: 'group', 'aria-label': 'Heatmap view' } }) as T;
	const year = row.createEl('button', {
		cls: 'sw-view-chip',
		text: 'Year',
		attr: { type: 'button', 'aria-pressed': 'true', 'aria-label': 'Year view, shown' },
	}) as T;
	year.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onSelect(null); });
	for (const view of LOCKED_VIEWS) {
		const label = view === 'month' ? 'Month' : 'Week';
		const btn = row.createEl('button', {
			cls: 'sw-view-chip',
			attr: {
				type: 'button',
				'aria-expanded': selected === view ? 'true' : 'false',
				'aria-label': `${label} view, part of Streakwise Pro`,
			},
		}) as T;
		btn.createSpan({ text: label });
		btn.createSpan({ cls: 'sw-view-pro', text: 'Pro' });
		btn.addEventListener('click', (e) => {
			e.preventDefault();
			e.stopPropagation();
			onSelect(selected === view ? null : view);
		});
	}
	return row;
}

export function renderViewPreview<T extends LinkHost>(
	parent: T,
	view: LockedView,
	actions: { open: () => void; openUrl: (url: string) => void },
): T {
	const card = parent.createDiv({ cls: 'sw-pro-card sw-view-preview' }) as T;
	const head = card.createDiv({ cls: 'sw-pro-card-head' }) as T;
	head.createSpan({ cls: 'sw-pro-card-title', text: view === 'month' ? 'Month view' : 'Week view' });
	head.createSpan({ cls: 'sw-pro-badge', text: 'Pro' });
	card.createDiv({ cls: 'sw-pro-card-body', text: viewPreviewCopy(view) });
	const actionsEl = card.createDiv({ cls: 'sw-pro-card-actions' }) as T;
	const btn = actionsEl.createEl('button', { cls: 'mod-cta', text: 'See Streakwise Pro', attr: { type: 'button' } }) as T;
	btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); actions.open(); });
	appendProPageLinks(card, actions.openUrl);
	return card;
}
