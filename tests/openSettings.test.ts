// The four "See Streakwise Pro" entry points scroll to the Pro section.
// "Streakwise settings" stays a plain settings open (no scroll).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeEl, Menu, Setting } from 'obsidian';
import { HeatmapBlock } from '../src/obsidian/heatmapBlock';
import { openPluginSettings } from '../src/commands/upgrade';
import { CLASSIC_RULE } from '../src/core/rules';

function host() {
	const calls: Array<{ scrollToPro?: boolean } | undefined> = [];
	const scheduled: boolean[] = [];
	const app = { setting: { open() {}, openTabById(_id: string) {} } };
	const plugin = {
		openSettings(opts?: { scrollToPro?: boolean }) {
			calls.push(opts);
			openPluginSettings(app, 'streakwise', opts?.scrollToPro === true, () => { scheduled.push(true); });
		},
		license: { isPro: () => false, isConfigured: () => true },
	};
	const block = new HeatmapBlock(new FakeEl() as never, 'habit: run', plugin as never);
	return { block, calls, scheduled };
}

test('the four See Pro entry points call openPluginSettings with scrollToPro', () => {
	Menu.opened.length = 0;
	Setting.created.length = 0;
	const { block, calls, scheduled } = host();
	const ui = block as unknown as {
		containerEl: FakeEl;
		openMenu(evt: unknown, o: unknown): void;
		renderRulePreview(rule: unknown, values: Map<string, number>, today: string, weekStart: 0 | 1, classicCurrent: number, proSoon: boolean): void;
		renderLockedView(locked: string[], proSoon: boolean): void;
	};

	ui.renderLockedView(['Month view'], false);
	const locked = ui.containerEl.querySelector('button');
	assert.equal(locked?.textContent, 'See Streakwise Pro');
	locked?.click();

	ui.containerEl.empty();
	ui.renderRulePreview({ ...CLASSIC_RULE, goalPerWeek: 5 }, new Map(), '2026-12-13', 1, 3, false);
	const flex = ui.containerEl.querySelector('button');
	assert.equal(flex?.textContent, 'See Streakwise Pro');
	flex?.click();

	ui.openMenu({}, {
		isPro: false,
		proSoon: false,
		canExport: true,
		today: '2026-12-13',
		weekStart: 1,
		source: { folder: 'Daily', format: 'YYYY-MM-DD', origin: 'Streakwise settings' },
		index: { byDay: new Map(), duplicates: [] },
		habit: 'run',
		values: new Map<string, number>(),
		rule: { ...CLASSIC_RULE, goalPerWeek: 5 },
	});
	const menu = Menu.opened.at(-1);
	assert.ok(menu);
	assert.ok(menu.items.some((i) => i.title === 'Streakwise settings'));
	menu.items.find((i) => i.title === 'Export as PNG (Pro)')?.activate();
	menu.items.find((i) => i.title === 'Preview a flexible streak')?.activate();
	const learn = Setting.created.find((s) => s.buttons.some((b) => b.text === 'See Streakwise Pro'));
	assert.ok(learn);
	learn.buttons.find((b) => b.text === 'See Streakwise Pro')?.click?.();

	assert.deepEqual(calls, [
		{ scrollToPro: true },
		{ scrollToPro: true },
		{ scrollToPro: true },
		{ scrollToPro: true },
	]);
	assert.equal(scheduled.length, 4, 'openPluginSettings schedules the Pro scroll for each entry');

	menu.items.find((i) => i.title === 'Streakwise settings')?.activate();
	assert.equal(calls.length, 5);
	assert.equal(calls[4], undefined, 'the general settings item does not scroll to Pro');
	assert.equal(scheduled.length, 4);
});
