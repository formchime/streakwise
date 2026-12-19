import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLASSIC_RULE } from '../src/core/rules';
import { habitCsv, habitSummaryMarkdown } from '../src/core/csvExport';

const TODAY = '2026-10-21';

test('csv: header, oldest day first, done flag, quoted habit names', () => {
	const csv = habitCsv([
		{ habit: 'run, daily', values: new Map([['2026-10-21', 1], ['2026-10-19', 0]]), rule: CLASSIC_RULE },
		{ habit: 'read', values: new Map([['2026-10-20', 30]]), rule: { ...CLASSIC_RULE, min: 20 } },
	]);
	const lines = csv.trim().split('\n');
	assert.equal(lines[0], 'date,habit,value,done');
	assert.equal(lines[1], '2026-10-19,"run, daily",0,false');
	assert.equal(lines[2], '2026-10-20,read,30,true');
	assert.equal(lines[3], '2026-10-21,"run, daily",1,true');
	assert.equal(habitCsv([{ habit: 'read', values: new Map([['2026-10-20', 10]]), rule: { ...CLASSIC_RULE, min: 20 } }]).includes(',false'), true);
});

test('summary markdown: streak, last 30 days, total days, and a flexible rule', () => {
	const values = new Map([['2026-10-19', 1], ['2026-10-20', 1], ['2026-10-21', 1]]);
	const md = habitSummaryMarkdown([{ habit: 'run', values, rule: CLASSIC_RULE }], TODAY, 1);
	assert.match(md, /# Streakwise summary · 2026-10-21/);
	assert.match(md, /## Run/);
	assert.match(md, /Current streak: 3 days/);
	assert.match(md, /Longest streak: 3 days/);
	assert.match(md, /Last 30 days: 3\/3 \(100%\)/);
	assert.match(md, /Total active days: 3/);
	assert.equal(md.includes('Rule:'), false);

	const flex = habitSummaryMarkdown([{ habit: 'run', values, rule: { ...CLASSIC_RULE, freezesPerMonth: 2 } }], TODAY, 1);
	assert.match(flex, /Rule: 2 freezes a month/);
});
