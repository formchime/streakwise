import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeNode } from './mocks/fakeDom';
import { CLASSIC_RULE } from '../src/core/rules';
import { dayTooltip, dayTooltipText, formatDisplayDay, streakEndingOn } from '../src/core/dayTooltip';
import { fillDayTooltip, hideDayTooltip } from '../src/ui/dayTooltip';
import type { Cell } from '../src/core/heatmapModel';

const TODAY = '2026-10-21';

const cell = (over: Partial<Cell> & { day: string }): Cell => ({
	value: null, level: 0, future: false, before: false, mark: null, ...over,
});

test('tooltip: display date is weekday, day, month and year', () => {
	assert.equal(formatDisplayDay('2026-10-21'), 'Wednesday, 21 October 2026');
	assert.equal(formatDisplayDay('2026-01-01'), 'Thursday, 1 January 2026');
});

test('tooltip: done day reports the streak ending that day', () => {
	const values = new Map([['2026-10-19', 1], ['2026-10-20', 1], ['2026-10-21', 1]]);
	assert.equal(streakEndingOn(values, TODAY, CLASSIC_RULE), 3);
	const tip = dayTooltip(cell({ day: TODAY, value: 1, level: 4 }), 'run', values, TODAY, CLASSIC_RULE);
	assert.equal(tip.status, 'Done');
	assert.equal(tip.streak, 'Day 3 of a streak.');
	assert.match(tip.action, /today/);
	assert.match(dayTooltipText(tip), /Wednesday, 21 October 2026/);
	assert.match(dayTooltipText(tip), /Run: Done/);
});

test('tooltip: amount, miss, today still open, rest, freeze, future', () => {
	const values = new Map([['2026-10-18', 1], ['2026-10-19', 1], ['2026-10-20', 0]]);
	assert.equal(dayTooltip(cell({ day: '2026-10-19', value: 30, level: 3 }), 'exercise', values, TODAY, CLASSIC_RULE).status, 'Done · 30');
	const missed = dayTooltip(cell({ day: '2026-10-20', value: 0 }), 'run', values, TODAY, CLASSIC_RULE);
	assert.equal(missed.status, 'Not done');
	assert.equal(missed.streak, 'Ended a 2-day streak.');
	const open = dayTooltip(cell({ day: TODAY, value: null }), 'run', new Map([['2026-10-20', 1]]), TODAY, CLASSIC_RULE);
	assert.equal(open.status, 'No entry');
	assert.equal(open.streak, 'Log today to keep a 1-day streak.');
	assert.equal(dayTooltip(cell({ day: '2026-10-18', mark: 'rest' }), 'run', values, TODAY, CLASSIC_RULE).status, 'Rest day');
	assert.equal(dayTooltip(cell({ day: '2026-10-18', mark: 'frozen' }), 'run', values, TODAY, CLASSIC_RULE).status, 'Missed, covered by a freeze');
	const future = dayTooltip(cell({ day: '2026-10-22', future: true }), 'run', values, TODAY, CLASSIC_RULE);
	assert.equal(future.status, 'Upcoming');
	assert.equal(future.action, '');
	assert.equal(dayTooltip(cell({ day: '2026-01-02', before: true }), 'run', values, TODAY, CLASSIC_RULE).status, 'Before tracking started');
});

test('tooltip card: shows date, status and streak, then hides', () => {
	const tipEl = new FakeNode();
	const tip = dayTooltip(cell({ day: TODAY, value: 1, level: 4 }), 'run', new Map([[TODAY, 1]]), TODAY, CLASSIC_RULE);
	fillDayTooltip(tipEl, tip);
	assert.ok(tipEl.hasClass('sw-tip-visible'));
	assert.match(tipEl.textContent, /Wednesday, 21 October 2026/);
	assert.match(tipEl.textContent, /Run: Done/);
	assert.match(tipEl.textContent, /Started a streak/);
	hideDayTooltip(tipEl);
	assert.equal(tipEl.hasClass('sw-tip-visible'), false);
	assert.equal(tipEl.textContent, '');
});
