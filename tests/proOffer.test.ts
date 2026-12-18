// 0.4.5: milestone prompt, cooldown, and locked view chips. Free year tracking stays available.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeNode } from './mocks/fakeDom';
import { addDays } from '../src/core/dates';
import { sanitizeSettings, PlainSettings } from '../src/core/settingsSanitize';
import { BUNDLE_URL } from '../src/license/consentUi';
import { DEFAULT_SETTINGS } from '../src/settings';
import {
	MILESTONE_COOLDOWN_DAYS,
	PRODUCT_URL,
	lockedCardCopy,
	milestoneCooldownUntil,
	milestoneReached,
	milestoneText,
	renderMilestoneHint,
	renderViewChips,
	renderViewPreview,
	shouldShowMilestone,
	shouldShowViewChips,
	showGenericHint,
	viewPreviewCopy,
	workflowPrompt,
	MilestoneState,
	ViewChipState,
} from '../src/ui/proOffer';

const TODAY = '2026-12-18';

const milestoneBase: MilestoneState = {
	isPro: false,
	proSoon: false,
	dismissedMilestone: 0,
	cooldownUntil: '',
	plainSingleHabit: true,
	proCardShown: false,
	hasErrors: false,
};

const chipsBase: ViewChipState = {
	isPro: false,
	proSoon: false,
	hasErrors: false,
	lockedCard: false,
	singleHabit: true,
	view: 'year',
};

test('milestone: 7, 30, 100 and 365, and nothing in between', () => {
	assert.equal(milestoneReached(0), null);
	assert.equal(milestoneReached(6), null);
	assert.equal(milestoneReached(7), 7);
	assert.equal(milestoneReached(29), 7);
	assert.equal(milestoneReached(30), 30);
	assert.equal(milestoneReached(99), 30);
	assert.equal(milestoneReached(100), 100);
	assert.equal(milestoneReached(364), 100);
	assert.equal(milestoneReached(365), 365);
	assert.equal(milestoneReached(400), 365);
	assert.equal(milestoneReached(Number.NaN), null);
});

test('milestone: hidden for Pro, an unconfigured build, a closed milestone, a cooldown, or another Pro card', () => {
	assert.equal(shouldShowMilestone(milestoneBase, TODAY, 7), true);
	assert.equal(shouldShowMilestone(milestoneBase, TODAY, null), false);
	assert.equal(shouldShowMilestone(milestoneBase, TODAY, 8), false);
	assert.equal(shouldShowMilestone({ ...milestoneBase, isPro: true }, TODAY, 30), false);
	assert.equal(shouldShowMilestone({ ...milestoneBase, proSoon: true }, TODAY, 30), false);
	assert.equal(shouldShowMilestone({ ...milestoneBase, plainSingleHabit: false }, TODAY, 30), false);
	assert.equal(shouldShowMilestone({ ...milestoneBase, proCardShown: true }, TODAY, 30), false);
	assert.equal(shouldShowMilestone({ ...milestoneBase, hasErrors: true }, TODAY, 30), false);
	assert.equal(shouldShowMilestone({ ...milestoneBase, dismissedMilestone: 7 }, TODAY, 7), false);
	assert.equal(shouldShowMilestone({ ...milestoneBase, dismissedMilestone: 7 }, TODAY, 30), true);
	const until = milestoneCooldownUntil(TODAY);
	assert.equal(until, addDays(TODAY, MILESTONE_COOLDOWN_DAYS));
	assert.equal(MILESTONE_COOLDOWN_DAYS, 14);
	assert.equal(shouldShowMilestone({ ...milestoneBase, dismissedMilestone: 7, cooldownUntil: until }, TODAY, 30), false);
	assert.equal(shouldShowMilestone({ ...milestoneBase, dismissedMilestone: 7, cooldownUntil: until }, addDays(until, -1), 30), false);
	assert.equal(shouldShowMilestone({ ...milestoneBase, dismissedMilestone: 7, cooldownUntil: until }, until, 30), true);
	assert.equal(shouldShowMilestone({ ...milestoneBase, cooldownUntil: 'not-a-date' }, TODAY, 7), true);
});

test('milestone copy names a benefit and does not invent a price', () => {
	assert.match(milestoneText(7), /month view/);
	assert.match(milestoneText(7), /2 freezes a month/);
	assert.match(milestoneText(30), /PNG/);
	assert.match(milestoneText(100), /year-to-date/);
	assert.match(milestoneText(365), /several habits/);
	for (const m of [7, 30, 100, 365]) {
		assert.equal(milestoneText(m).includes('US$'), false, String(m));
		assert.equal(/discount|%\s*off|sale/i.test(milestoneText(m)), false, String(m));
	}
});

test('workflow: streak save, then milestone, then the general hint; a reached milestone replaces the hint', () => {
	assert.equal(workflowPrompt({ streakSave: true, milestone: true, hint: true }), 'streak-save');
	assert.equal(workflowPrompt({ streakSave: false, milestone: true, hint: true }), 'milestone');
	assert.equal(workflowPrompt({ streakSave: false, milestone: false, hint: true }), 'hint');
	assert.equal(workflowPrompt({ streakSave: false, milestone: false, hint: false }), 'none');
	assert.equal(showGenericHint(true, null), true);
	assert.equal(showGenericHint(true, 7), false);
	assert.equal(showGenericHint(false, null), false);
});

test('view chips: only on a free year heatmap with one habit and no lock card', () => {
	assert.equal(shouldShowViewChips(chipsBase), true);
	assert.equal(shouldShowViewChips({ ...chipsBase, isPro: true }), false);
	assert.equal(shouldShowViewChips({ ...chipsBase, proSoon: true }), false);
	assert.equal(shouldShowViewChips({ ...chipsBase, hasErrors: true }), false);
	assert.equal(shouldShowViewChips({ ...chipsBase, lockedCard: true }), false);
	assert.equal(shouldShowViewChips({ ...chipsBase, singleHabit: false }), false);
	assert.equal(shouldShowViewChips({ ...chipsBase, view: 'month' }), false);
});

test('locked card and view preview keep the free year view and the existing price', () => {
	const card = lockedCardCopy(['Month view', 'Multiple habits'], false);
	assert.match(card.title, /Month view and Multiple habits: part of Streakwise Pro/);
	assert.match(card.body, /US\$12 once/);
	assert.match(card.body, /free yearly heatmap of one habit stays available/);
	assert.match(card.body, /side by side/);
	const soon = lockedCardCopy(['Week view'], true);
	assert.match(soon.title, /planned for Streakwise Pro/);
	assert.equal(soon.body.includes('US$'), false);
	assert.match(soon.body, /free yearly heatmap/);
	assert.match(viewPreviewCopy('month'), /US\$12 once/);
	assert.match(viewPreviewCopy('month'), /year view on this block stays free/);
	assert.match(viewPreviewCopy('week'), /this week at a glance/);
	assert.equal(viewPreviewCopy('week').includes('US$39'), false);
});

test('milestone line: settings button, product page link, close, no inline styles', () => {
	const root = new FakeNode();
	const opened: string[] = [];
	let settings = 0;
	let dismissed = 0;
	const line = renderMilestoneHint(root, 30, {
		open: () => { settings++; },
		openUrl: (u) => { opened.push(u); },
		dismiss: () => { dismissed++; },
	}, () => {});
	assert.ok(line.hasClass('sw-milestone'));
	const button = line.children.find((c) => c.tag === 'button' && c.text === 'See Streakwise Pro');
	const page = line.children.find((c) => c.tag === 'a');
	const close = line.children.find((c) => c.getAttribute('aria-label') === 'Hide this streak milestone');
	assert.ok(button && page && close);
	assert.equal(page.getAttribute('href'), PRODUCT_URL);
	assert.equal(page.getAttribute('target'), '_blank');
	assert.match(page.textContent ?? '', /Product page/);
	button.click();
	page.click();
	close.click();
	assert.equal(settings, 1);
	assert.deepEqual(opened, [PRODUCT_URL]);
	assert.equal(dismissed, 1);
	const all = (n: FakeNode): FakeNode[] => [n, ...n.children.flatMap(all)];
	for (const n of all(line)) assert.equal(n.getAttribute('style'), null);
});

test('view chips toggle a preview and do not pretend the locked view is showing', () => {
	const root = new FakeNode();
	const picks: Array<'month' | 'week' | null> = [];
	const row = renderViewChips(root, null, (v) => { picks.push(v); });
	const buttons = row.children.filter((c) => c.tag === 'button');
	assert.equal(buttons.length, 3);
	assert.equal(buttons[0]?.getAttribute('aria-pressed'), 'true');
	assert.equal(buttons[1]?.getAttribute('aria-expanded'), 'false');
	assert.match(buttons[1]?.textContent ?? '', /Month/);
	assert.match(buttons[1]?.textContent ?? '', /Pro/);
	buttons[1]?.click();
	buttons[2]?.click();
	buttons[0]?.click();
	assert.deepEqual(picks, ['month', 'week', null]);

	const open = new FakeNode();
	renderViewChips(open, 'month', () => {});
	const month = open.children[0]?.children.filter((c) => c.tag === 'button')[1];
	assert.equal(month?.getAttribute('aria-expanded'), 'true');
	const again: Array<'month' | 'week' | null> = [];
	const toggling = new FakeNode();
	renderViewChips(toggling, 'month', (v) => { again.push(v); });
	toggling.children[0]?.children.filter((c) => c.tag === 'button')[1]?.click();
	assert.deepEqual(again, [null]);
});

test('view preview links to the product page and the bundle, and the primary button opens settings', () => {
	const root = new FakeNode();
	const opened: string[] = [];
	let settings = 0;
	const card = renderViewPreview(root, 'week', { open: () => { settings++; }, openUrl: (u) => { opened.push(u); } });
	assert.match(card.textContent ?? '', /US\$12 once/);
	assert.match(card.textContent ?? '', /US\$39/);
	const cta = card.find((n) => n.tag === 'button' && n.text === 'See Streakwise Pro');
	const links = card.querySelectorAll('a');
	assert.equal(links[0]?.getAttribute('href'), PRODUCT_URL);
	assert.equal(links[1]?.getAttribute('href'), BUNDLE_URL);
	cta?.click();
	links[0]?.click();
	links[1]?.click();
	assert.equal(settings, 1);
	assert.deepEqual(opened, [PRODUCT_URL, BUNDLE_URL]);
	assert.equal(card.textContent?.includes('https://'), false);
});

test('milestone dismissal is stored as a number and a date, and bad values fall back', () => {
	assert.equal(DEFAULT_SETTINGS.proMilestoneDismissed, 0);
	assert.equal(DEFAULT_SETTINGS.proMilestoneCooldownUntil, '');
	const D: PlainSettings = {
		sourceMode: 'auto', customFolder: '', customFormat: 'YYYY-MM-DD', defaultHabit: '', weekStart: 1, palette: 'accent',
		exportFolder: 'Streakwise exports', proHintDismissed: false, proMilestoneDismissed: 0, proMilestoneCooldownUntil: '',
		sourceCheckboxes: false, sourceInlineFields: false, sourceTags: false, habitMappingText: '',
	};
	assert.equal(sanitizeSettings({ proMilestoneDismissed: 30, proMilestoneCooldownUntil: '2026-12-18' }, D).proMilestoneDismissed, 30);
	assert.equal(sanitizeSettings({ proMilestoneCooldownUntil: '2026-12-18' }, D).proMilestoneCooldownUntil, '2026-12-18');
	for (const bad of ['30', 1.5, -1, true, null]) {
		assert.equal(sanitizeSettings({ proMilestoneDismissed: bad }, D).proMilestoneDismissed, 0, String(bad));
	}
	for (const bad of ['2026-13-01', 'tomorrow', 1, null]) {
		assert.equal(sanitizeSettings({ proMilestoneCooldownUntil: bad }, D).proMilestoneCooldownUntil, '', String(bad));
	}
	assert.equal(sanitizeSettings({}, D).proMilestoneDismissed, 0);
	assert.equal(sanitizeSettings({}, D).proMilestoneCooldownUntil, '');
});
