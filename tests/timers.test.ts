// 2026-12-01: retry/sleep timers are cancelled when the settings tab hides or the plugin unloads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TimerSet, TimerApi } from '../src/core/timers';
import { StreakwiseSettingTab } from '../src/settings';

function fakeApi() {
	let next = 1;
	const live = new Map<number, () => void>();
	const api: TimerApi = {
		setTimeout: (fn) => { const id = next++; live.set(id, fn); return id; },
		clearTimeout: (id) => { live.delete(id); },
	};
	const runAll = () => { for (const [id, fn] of [...live]) { live.delete(id); fn(); } };
	return { api, live, runAll };
}

test('TimerSet: fires, then forgets the id', () => {
	const f = fakeApi();
	const t = new TimerSet(() => f.api);
	let ran = 0;
	t.set(() => ran++, 50);
	assert.equal(t.pending, 1);
	f.runAll();
	assert.equal(ran, 1);
	assert.equal(t.pending, 0);
});

test('TimerSet: clearAll cancels pending timeouts but allows new ones', () => {
	const f = fakeApi();
	const t = new TimerSet(() => f.api);
	let ran = 0;
	t.set(() => ran++, 50);
	t.set(() => ran++, 50);
	t.clearAll();
	assert.equal(f.live.size, 0);
	f.runAll();
	assert.equal(ran, 0);
	t.set(() => ran++, 50);
	f.runAll();
	assert.equal(ran, 1);
});

test('TimerSet: dispose cancels, refuses new timeouts, and sleep never resolves', async () => {
	const f = fakeApi();
	const t = new TimerSet(() => f.api);
	let resolved = false;
	void t.sleep(1000).then(() => { resolved = true; });
	t.dispose();
	assert.equal(f.live.size, 0);
	assert.equal(t.set(() => {}, 10), null);
	void t.sleep(10).then(() => { resolved = true; });
	assert.equal(f.live.size, 0);
	f.runAll();
	await new Promise((r) => setImmediate(r));
	assert.equal(resolved, false);
});

test('TimerSet: a timeout that fires after dispose does no work', () => {
	const f = fakeApi();
	const t = new TimerSet(() => ({ setTimeout: f.api.setTimeout, clearTimeout: () => {} })); // clear ignored
	let ran = 0;
	t.set(() => ran++, 50);
	t.dispose();
	f.runAll();
	assert.equal(ran, 0);
});

test('settings tab: hide() and cancelScrollToPro() clear the scroll-to-Pro retry timer and frame', () => {
	const f = fakeApi();
	const frames = new Map<number, () => void>();
	let cancelledFrames = 0;
	const g = globalThis as { window?: unknown; document?: unknown };
	const origWindow = g.window;
	g.window = {
		...f.api,
		requestAnimationFrame: (cb: () => void) => { frames.set(1, cb); return 1; },
		cancelAnimationFrame: (id: number) => { if (frames.delete(id)) cancelledFrames++; },
	};
	try {
		const plugin = { settings: {}, license: { isConfigured: () => false, isPro: () => false } };
		const tab = new StreakwiseSettingTab({} as never, plugin as never);
		// Consent never shows in this bare tab, so the retry loop keeps rescheduling.
		(tab as unknown as { scrollToProSection: () => boolean }).scrollToProSection = () => false;
		tab.scheduleScrollToPro();
		// Hiding before the first frame cancels the frame.
		tab.hide();
		assert.equal(cancelledFrames, 1);
		assert.equal(f.live.size, 0);

		tab.scheduleScrollToPro();
		frames.get(1)!();
		assert.equal(f.live.size, 1, 'retry scheduled');
		tab.hide();
		assert.equal(f.live.size, 0, 'retry cleared on hide');

		tab.scheduleScrollToPro();
		frames.get(1)!();
		assert.equal(f.live.size, 1);
		tab.cancelScrollToPro(); // what plugin.onunload() calls
		assert.equal(f.live.size, 0, 'retry cleared on unload');
	} finally {
		g.window = origWindow;
	}
});
