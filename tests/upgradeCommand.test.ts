import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeEl, Setting, setDeclarative } from 'obsidian';
import { StreakwiseSettingTab } from '../src/settings';
import { openPluginSettings, registerUpgradeCommand, upgradeCommandVisible, UpgradeCommandHost } from '../src/commands/upgrade';
import { createProScroll, findProSection, scrollProSectionIntoView, ScrollTimers } from '../src/ui/scrollToPro';
import { EMPTY_LICENSE } from '../src/license/types';

function host(opts: { isPro: boolean; isConfigured?: boolean; checkoutReady?: boolean }) {
	const opened: Array<{ scrollToPro?: boolean } | undefined> = [];
	let command: { id: string; name: string; checkCallback: (checking: boolean) => boolean } | undefined;
	const plugin: UpgradeCommandHost = {
		license: { isPro: () => opts.isPro, isConfigured: () => opts.isConfigured !== false },
		addCommand(cmd) { command = cmd; },
		openSettings(o) { opened.push(o); },
	};
	if (opts.checkoutReady === undefined) registerUpgradeCommand(plugin);
	else registerUpgradeCommand(plugin, opts.checkoutReady);
	assert.ok(command);
	return { command, opened };
}

test('upgrade command is visible only when Pro is off and checkout is available', () => {
	assert.equal(upgradeCommandVisible(false, true), true);
	assert.equal(upgradeCommandVisible(true, true), false);
	assert.equal(upgradeCommandVisible(false, false), false);
	assert.equal(upgradeCommandVisible(true, false), false);

	const shown = host({ isPro: false });
	assert.equal(shown.command.id, 'upgrade-or-enter-license');
	assert.equal(/streakwise|obsidian/i.test(shown.command.id), false);
	assert.equal(shown.command.name, 'Upgrade to Pro or enter license key');
	assert.equal(shown.command.checkCallback(true), true);
	assert.deepEqual(shown.opened, [], 'checking does not open settings');
	assert.equal(shown.command.checkCallback(false), true);
	assert.deepEqual(shown.opened, [{ scrollToPro: true }]);

	const pro = host({ isPro: true });
	assert.equal(pro.command.checkCallback(true), false);
	assert.equal(pro.command.checkCallback(false), false);
	assert.deepEqual(pro.opened, []);

	const free = host({ isPro: false, checkoutReady: false });
	assert.equal(free.command.checkCallback(true), false);
	assert.equal(free.command.checkCallback(false), false);
	assert.deepEqual(free.opened, []);

	const unconfigured = host({ isPro: false, isConfigured: false });
	assert.equal(unconfigured.command.checkCallback(true), false);
	assert.equal(unconfigured.command.checkCallback(false), false);
});

test('running the command opens the settings tab and scrolls to the Pro section', () => {
	const root = new FakeEl();
	const heading = root.createDiv({ cls: 'setting-item sw-pro-section' });
	const other = root.createDiv({ cls: 'setting-item' });
	other.createDiv({ cls: 'setting-item-name', text: 'Daily notes' });
	const opened: string[] = [];
	const app = {
		setting: {
			open() { opened.push('open'); },
			openTabById(id: string) { opened.push(id); },
		},
	};
	const scroll = createProScroll();
	let check!: (checking: boolean) => boolean;
	const plugin: UpgradeCommandHost = {
		license: { isPro: () => false, isConfigured: () => true },
		addCommand(cmd) { check = cmd.checkCallback; },
		openSettings(opts) {
			openPluginSettings(app, 'streakwise', opts?.scrollToPro === true, () => scroll.schedule(() => root));
		},
	};
	registerUpgradeCommand(plugin);
	assert.equal(check(false), true);
	assert.deepEqual(opened, ['open', 'streakwise']);
	assert.equal(heading.didScrollIntoView, true);
	assert.equal(other.didScrollIntoView, false);
});

test('opening settings without scrollToPro does not scroll, and a missing settings UI does nothing', () => {
	let scheduled = 0;
	const app = { setting: { open() {}, openTabById() {} } };
	openPluginSettings(app, 'streakwise', false, () => { scheduled++; });
	assert.equal(scheduled, 0);
	openPluginSettings({}, 'streakwise', true, () => { scheduled++; });
	assert.equal(scheduled, 0);
});

test('scroll prefers the Pro heading, then the Pro license name', () => {
	const marked = new FakeEl();
	const heading = marked.createDiv({ cls: 'sw-pro-section' });
	const named = marked.createDiv({ cls: 'setting-item' });
	named.createDiv({ cls: 'setting-item-name', text: 'Pro license' });
	assert.equal(findProSection(marked), heading);
	assert.equal(scrollProSectionIntoView(marked), true);
	assert.equal(heading.didScrollIntoView, true);
	assert.equal(named.didScrollIntoView, false);

	const root = new FakeEl();
	root.createDiv({ cls: 'setting-item' }).createDiv({ cls: 'setting-item-name', text: 'Daily notes' });
	const pro = root.createDiv({ cls: 'setting-item setting-item-heading' });
	pro.createDiv({ cls: 'setting-item-name', text: 'Pro license' });
	assert.equal(findProSection(root), pro);
	assert.equal(scrollProSectionIntoView(root), true);
	assert.equal(pro.didScrollIntoView, true);
	assert.equal(scrollProSectionIntoView(new FakeEl()), false);
	assert.equal(findProSection(null), null);
});

function manualTimers(): ScrollTimers & { pending: Array<() => void>; flush(): void } {
	const pending: Array<{ fn: () => void; id: number }> = [];
	let n = 0;
	return {
		pending: [] as Array<() => void>,
		setTimeout(fn) {
			const id = ++n;
			pending.push({ fn, id });
			return id;
		},
		clearTimeout(id) {
			const i = pending.findIndex((p) => p.id === id);
			if (i >= 0) pending.splice(i, 1);
		},
		flush() { pending.shift()?.fn(); },
		get length() { return pending.length; },
	} as ScrollTimers & { pending: Array<() => void>; flush(): void; length: number };
}

test('scroll retries until the Pro section is drawn, and cancel stops it', () => {
	const timers = manualTimers() as ScrollTimers & { flush(): void; length: number };
	let root: FakeEl | null = null;
	const scroll = createProScroll(timers);
	scroll.schedule(() => root);
	assert.equal(timers.length, 1, 'waiting for the tab to draw');
	root = new FakeEl();
	const heading = root.createDiv({ cls: 'sw-pro-section' });
	timers.flush();
	assert.equal(heading.didScrollIntoView, true);
	assert.equal(timers.length, 0);

	const again = createProScroll(timers);
	let late: FakeEl | null = null;
	again.schedule(() => late);
	again.cancel();
	timers.flush();
	late = new FakeEl();
	late.createDiv({ cls: 'sw-pro-section' });
	assert.equal(late.querySelector('.sw-pro-section')?.didScrollIntoView, false);
	assert.equal(timers.length, 0);
});

test('legacy settings display marks the Pro heading so the command can scroll to it', () => {
	setDeclarative(false);
	const prevDocument = (globalThis as { document?: unknown }).document;
	const anyStub = (): unknown => {
		const f = function () { return anyStub(); };
		return new Proxy(f, { get: (_t, k) => (k === Symbol.toPrimitive ? () => '' : anyStub()), apply: () => anyStub(), set: () => true });
	};
	(globalThis as { document?: unknown }).document ??= anyStub();
	try {
		const plugin = {
			settings: { sourceMode: 'custom', customFolder: 'Daily', customFormat: 'YYYY-MM-DD', defaultHabit: '', weekStart: 1, palette: 'accent', exportFolder: 'x', license: { ...EMPTY_LICENSE } },
			license: { isConfigured: () => true, isPro: () => false, graceDaysLeft: () => 0, state: { ...EMPTY_LICENSE } },
			keyStore: { kind: 'keychain' },
			deviceCode: 'a1b2',
			deviceLabel: 'Obsidian – Linux – a1b2',
			saveSettings: async () => {},
			refreshAfterSettings: () => {},
		};
		const app = { internalPlugins: { getPluginById: () => null }, plugins: { getPlugin: () => null }, vault: { getConfig: () => null } };
		const tab = new StreakwiseSettingTab(app as never, plugin as never);
		tab.regionGet = async () => ({ status: 200, json: { blocked: false } });
		Setting.created.length = 0;
		tab.display();
		const heading = Setting.created.find((s) => s.name === 'Pro license');
		assert.ok(heading?.settingEl.hasClass('sw-pro-section'));
		const daily = Setting.created.find((s) => s.name === 'Daily notes');
		assert.equal(daily?.settingEl.hasClass('sw-pro-section'), false);
		tab.containerEl.appendChild(heading.settingEl);
		tab.scheduleScrollToPro();
		assert.equal(heading.settingEl.didScrollIntoView, true);
		tab.hide();
	} finally {
		setDeclarative(true);
		(globalThis as { document?: unknown }).document = prevDocument;
	}
});
