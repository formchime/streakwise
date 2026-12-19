import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeNode } from './mocks/fakeDom';
import { CLASSIC_RULE } from '../src/core/rules';
import {
	frontmatterKey,
	habitLooksNumeric,
	parseCheckInAmount,
	planCheckIn,
	suggestedAmount,
} from '../src/core/checkIn';
import { renderCheckInBar } from '../src/ui/checkInBar';

const TODAY = '2026-10-21';

test('check-in: boolean habit toggles between Check in today and Undo', () => {
	const empty = planCheckIn(new Map(), TODAY, CLASSIC_RULE, 'Exercise');
	assert.equal(empty.done, false);
	assert.equal(empty.numeric, false);
	assert.equal(empty.buttonLabel, 'Check in today');
	assert.equal(empty.checkInValue, true);
	assert.match(empty.ariaLabel, /Check in Exercise/);

	const done = planCheckIn(new Map([[TODAY, 1]]), TODAY, CLASSIC_RULE, 'Exercise');
	assert.equal(done.done, true);
	assert.equal(done.buttonLabel, 'Undo today\'s check-in');
	assert.equal(done.undoValue, false);
});

test('check-in: numeric history asks for an amount and suggests the last one', () => {
	const values = new Map([['2026-10-19', 30], ['2026-10-20', 45]]);
	assert.equal(habitLooksNumeric(values), true);
	assert.equal(habitLooksNumeric(new Map([[TODAY, 1], ['2026-10-20', 0]])), false);
	assert.equal(suggestedAmount(values, TODAY, CLASSIC_RULE), 45);
	const plan = planCheckIn(values, TODAY, CLASSIC_RULE, 'Exercise');
	assert.equal(plan.numeric, true);
	assert.equal(plan.buttonLabel, 'Log today');
	assert.equal(plan.suggestedAmount, 45);
	assert.equal(planCheckIn(new Map([[TODAY, 20]]), TODAY, { ...CLASSIC_RULE, min: 30 }, 'Exercise').done, false);
	assert.equal(planCheckIn(new Map([[TODAY, 30]]), TODAY, { ...CLASSIC_RULE, min: 30 }, 'Exercise').done, true);
});

test('check-in: frontmatter key keeps the spelling already in the note', () => {
	assert.equal(frontmatterKey({ Exercise: true }, 'exercise'), 'Exercise');
	assert.equal(frontmatterKey({ run: 1 }, 'run'), 'run');
	assert.equal(frontmatterKey({}, 'reading'), 'reading');
	assert.equal(frontmatterKey(undefined, 'reading'), 'reading');
});

test('check-in: amount prompt accepts a positive number only', () => {
	assert.equal(parseCheckInAmount('30'), 30);
	assert.equal(parseCheckInAmount(' 1,5 '), 1.5);
	assert.equal(parseCheckInAmount('0'), null);
	assert.equal(parseCheckInAmount('-2'), null);
	assert.equal(parseCheckInAmount(''), null);
	assert.equal(parseCheckInAmount('min'), null);
});

test('check-in bar: labelled button fires the click handler', () => {
	const root = new FakeNode();
	let clicks = 0;
	const plan = planCheckIn(new Map(), TODAY, CLASSIC_RULE, 'Run');
	const row = renderCheckInBar(root, plan, () => { clicks++; });
	assert.ok(row.hasClass('sw-checkin'));
	const btn = row.children[0] as FakeNode;
	assert.equal(btn.tag, 'button');
	assert.equal(btn.text, 'Check in today');
	assert.equal(btn.getAttribute('aria-label'), plan.ariaLabel);
	btn.click();
	assert.equal(clicks, 1);
});
