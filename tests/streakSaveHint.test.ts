// 0.4.3: Pro offer when a free daily streak was reset by a missed day.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeNode } from './mocks/fakeDom';
import { renderStreakSaveHint, shouldShowStreakSave, streakSaveOffer, streakSaveText, StreakSaveState } from '../src/ui/streakSaveHint';
import { addDays } from '../src/core/dates';
import { sanitizeSettings, PlainSettings } from '../src/core/settingsSanitize';
import { DEFAULT_SETTINGS } from '../src/settings';

const TODAY = '2026-12-16';
/** Done every day for `days` days ending today, except the listed offsets (days before today). */
function run(days: number, missed: number[]): Map<string, number> {
	const m = new Map<string, number>();
	for (let i = 0; i < days; i++) if (!missed.includes(i)) m.set(addDays(TODAY, -i), 1);
	return m;
}

test('streak save: offered when one missed day reset a long streak', () => {
	const o = streakSaveOffer(run(20, [3]), TODAY, 1);
	assert.ok(o);
	assert.equal(o.current, 3);
	assert.ok(o.withFreezes >= 19, String(o.withFreezes));
	assert.match(streakSaveText(o), /^A missed day reset this streak; it is 3 days\. With 2 freezes a month \(Streakwise Pro\), your notes give \d+ days\.$/);
});

test('streak save: not offered for an unbroken streak, a short history, or a small gain', () => {
	assert.equal(streakSaveOffer(run(30, []), TODAY, 1), null);
	assert.equal(streakSaveOffer(run(4, [1]), TODAY, 1), null);
	assert.equal(streakSaveOffer(new Map(), TODAY, 1), null);
	// Missed yesterday after a 2-day run: freezes would add only 2 days.
	assert.equal(streakSaveOffer(run(3, [2]), TODAY, 1), null);
});

test('streak save: never for Pro, the free-only build, after dismissal, or in multi-habit / rule blocks', () => {
	const o = streakSaveOffer(run(20, [3]), TODAY, 1);
	const base: StreakSaveState = { isPro: false, proSoon: false, dismissed: false, plainSingleHabit: true };
	assert.equal(shouldShowStreakSave(base, o), true);
	assert.equal(shouldShowStreakSave(base, null), false);
	assert.equal(shouldShowStreakSave({ ...base, isPro: true }, o), false);
	assert.equal(shouldShowStreakSave({ ...base, proSoon: true }, o), false);
	assert.equal(shouldShowStreakSave({ ...base, dismissed: true }, o), false);
	assert.equal(shouldShowStreakSave({ ...base, plainSingleHabit: false }, o), false);
});

test('streak save: one sentence, a labelled button and a labelled close button, no inline styles', () => {
	const o = { current: 0, withFreezes: 12 };
	assert.match(streakSaveText(o), /it ended\./);
	const root = new FakeNode();
	const urls: string[] = [];
	let opened = 0; let dismissed = 0; const icons: string[] = [];
	const line = renderStreakSaveHint(root, o, {
		open: () => { opened++; },
		openUrl: (u) => { urls.push(u); },
		dismiss: () => { dismissed++; },
	}, (_el, n) => { icons.push(n); });
	assert.ok(line.hasClass('sw-pro-hint'));
	assert.ok(line.hasClass('sw-streak-save'));
	const text = line.children[0];
	const open = line.children.find((c) => c.tag === 'button' && c.text === 'See Streakwise Pro');
	const page = line.children.find((c) => c.tag === 'a');
	const close = line.children.find((c) => c.getAttribute('aria-label') === 'Hide this streak tip');
	assert.equal(text?.text, streakSaveText(o));
	assert.equal(open?.tag, 'button');
	assert.equal(open?.getAttribute('type'), 'button');
	assert.equal(page?.getAttribute('href'), 'https://formchime.com/streakwise/');
	assert.equal(close?.getAttribute('aria-label'), 'Hide this streak tip');
	assert.deepEqual(icons, ['x']);
	open?.click();
	page?.click();
	close?.click();
	assert.deepEqual([opened, dismissed], [1, 1]);
	assert.deepEqual(urls, ['https://formchime.com/streakwise/']);
	const all = (n: FakeNode): FakeNode[] => [n, ...n.children.flatMap(all)];
	for (const n of all(line)) assert.equal(n.getAttribute('style'), null);
});

test('streak save: dismissal is stored, default off, validated on load', () => {
	assert.equal(DEFAULT_SETTINGS.streakSaveHintDismissed, false);
	const D: PlainSettings = { sourceMode: 'auto', customFolder: '', customFormat: 'YYYY-MM-DD', defaultHabit: '', weekStart: 1, palette: 'accent', exportFolder: 'Streakwise exports', proHintDismissed: false, streakSaveHintDismissed: false, sourceCheckboxes: false, sourceInlineFields: false, sourceTags: false, habitMappingText: '' };
	assert.equal(sanitizeSettings({ streakSaveHintDismissed: true }, D).streakSaveHintDismissed, true);
	for (const bad of ['true', 1, null]) assert.equal(sanitizeSettings({ streakSaveHintDismissed: bad }, D).streakSaveHintDismissed, false, String(bad));
	assert.equal(sanitizeSettings({}, D).streakSaveHintDismissed, false);
});
