import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeNode } from './mocks/fakeDom';
import { progressLine, progressSnapshot, totalActiveDays, windowRate } from '../src/core/progress';
import { buildHeatmapModel } from '../src/core/heatmapModel';
import { renderSummary } from '../src/ui/summary';

const TODAY = '2026-10-21';

test('progress: last 30 days ignores days before tracking started', () => {
	const values = new Map<string, number>([
		['2026-10-12', 1], ['2026-10-13', 1], ['2026-10-14', 0], ['2026-10-21', 1],
	]);
	const rate = windowRate(values, TODAY, 30);
	assert.equal(rate.elapsed, 10); // 12 Oct through 21 Oct
	assert.equal(rate.done, 3);
	assert.equal(rate.pct, 30);
});

test('progress: a full 30-day window counts missed days', () => {
	const values = new Map<string, number>([['2026-09-01', 1]]);
	for (let d = 22; d <= 30; d++) values.set(`2026-09-${d}`, d % 2 === 0 ? 1 : 0); // 5 done in Sep
	for (let d = 1; d <= 21; d++) values.set(`2026-10-${String(d).padStart(2, '0')}`, d % 2 === 0 ? 1 : 0); // 10 done in Oct
	const rate = windowRate(values, TODAY, 30);
	assert.equal(rate.elapsed, 30);
	assert.equal(rate.done, 15);
	assert.equal(rate.pct, 50);
	assert.equal(totalActiveDays(values), 16);
});

test('progress: empty history is a zero window, and the line names both figures', () => {
	const snap = progressSnapshot(new Map(), TODAY);
	assert.deepEqual(snap.last30, { done: 0, elapsed: 30, pct: 0 });
	assert.equal(snap.totalActiveDays, 0);
	assert.equal(progressLine(snap), 'Last 30 days 0/30 (0%) · 0 days total');
	assert.equal(progressLine({ last30: { done: 0, elapsed: 0, pct: 0 }, totalActiveDays: 0 }), 'Last 30 days — · 0 days total');
	assert.equal(progressLine({ last30: { done: 22, elapsed: 30, pct: 73 }, totalActiveDays: 1 }), 'Last 30 days 22/30 (73%) · 1 day total');
});

test('summary: last 30 days and total active days sit under the streak line', () => {
	const values = new Map([['2026-10-20', 1], ['2026-10-21', 1]]);
	const model = buildHeatmapModel({
		view: 'year', anchor: TODAY, today: TODAY, weekStart: 1, habits: ['run'],
		data: new Map([['run', values]]),
	});
	const root = new FakeNode();
	renderSummary(root as unknown as HTMLElement, model, model.habits[0]!, TODAY, false, values);
	const progress = root.querySelector('.sw-progress');
	assert.ok(progress);
	assert.match(progress!.textContent, /Last 30 days 2\/2 \(100%\)/);
	assert.match(progress!.textContent, /2 days total/);
	assert.match(root.querySelector('.sw-summary')?.getAttribute('aria-label') ?? '', /Last 30 days/);
});
