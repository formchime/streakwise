// Habit sources beyond frontmatter: checked tasks, inline fields, tags, mappings, and dedupe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TFile, TFolder } from 'obsidian';
import { addDays } from '../src/core/dates';
import { DailyEntry, dedupeByDay } from '../src/core/dailyEntries';
import { parseBodyHabits } from '../src/core/bodyHabits';
import { HabitSourceSettings, formatMappingText, habitValues, parseMappingText, readEntryHabit } from '../src/core/habitSources';
import { sanitizeSettings, PlainSettings } from '../src/core/settingsSanitize';
import { DailyNoteIndex } from '../src/obsidian/dataSource';
import { StreakwiseSettingTab } from '../src/settings';

const ON: HabitSourceSettings = {
	sourceCheckboxes: true,
	sourceInlineFields: true,
	sourceTags: true,
	habitMappingText: '',
};
const OFF: HabitSourceSettings = {
	sourceCheckboxes: false,
	sourceInlineFields: false,
	sourceTags: false,
	habitMappingText: '',
};

function entry(partial: Partial<DailyEntry> & Pick<DailyEntry, 'day'>): DailyEntry {
	return {
		path: partial.path ?? `Daily/${partial.day}.md`,
		day: partial.day,
		frontmatter: partial.frontmatter,
		tags: partial.tags,
		checkedTasks: partial.checkedTasks,
		inlineFields: partial.inlineFields,
	};
}

function only(sources: Partial<HabitSourceSettings>): HabitSourceSettings {
	return { ...OFF, ...sources };
}

test('checkboxes: a checked task counts as done, an unchecked task does not', () => {
	const parsed = parseBodyHabits([
		'- [x] run',
		'- [X] Read',
		'- [ ] meditate',
		'* [x] stretch',
		'+ [ ] skip',
		'1. [x] **focus**',
		'> - [x] walk #errand',
		'  - [x] swim',
		'- [-] cancelled',
		'- [/] partial',
		'- [ ]',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['run', 'Read', 'stretch', 'focus', 'walk', 'swim']);
	const day = entry({
		day: '2026-05-01',
		checkedTasks: parsed.checked,
	});
	assert.equal(readEntryHabit(day, 'run', only({ sourceCheckboxes: true })), 1);
	assert.equal(readEntryHabit(day, 'read', only({ sourceCheckboxes: true })), 1);
	assert.equal(readEntryHabit(day, 'focus', only({ sourceCheckboxes: true })), 1);
	assert.equal(readEntryHabit(day, 'walk', only({ sourceCheckboxes: true })), 1);
	assert.equal(readEntryHabit(day, 'meditate', only({ sourceCheckboxes: true })), null);
	assert.equal(readEntryHabit(day, 'skip', only({ sourceCheckboxes: true })), null);
	assert.equal(readEntryHabit(day, 'cancelled', only({ sourceCheckboxes: true })), null);
	assert.equal(readEntryHabit(day, 'partial', only({ sourceCheckboxes: true })), null);
	// Two checked lines for the same habit still count once.
	const twice = entry({ day: '2026-05-02', checkedTasks: ['run', 'Run'] });
	assert.equal(readEntryHabit(twice, 'run', only({ sourceCheckboxes: true })), 1);
});

test('inline fields: keys and numbers follow frontmatter rules', () => {
	const parsed = parseBodyHabits([
		'habit:: 30',
		'run:: true',
		'read:: 30 min',
		'steps:: 1,000',
		'sleep:: 1,5',
		'done:: false',
		'blank::',
		'noise:: banana',
		'later:: 4',
		'later:: 9',
		'first bad then good',
		'skip:: nope',
		'keep:: 4',
		'Today (distance:: 5.5km) felt fine and mood:: great',
		'[pages:: 12]',
		'run:: true today',
		'also:: true today',
	].join('\n'));
	const byKey = Object.fromEntries(parsed.inline.map((f) => [f.key.toLowerCase(), f.value]));
	assert.equal(byKey.habit, 30);
	assert.equal(byKey.run, 1);
	assert.equal(byKey.read, 30);
	assert.equal(byKey.steps, 1000);
	assert.equal(byKey.sleep, 1.5);
	assert.equal(byKey.done, 0);
	assert.equal(byKey.blank, undefined);
	assert.equal(byKey.noise, undefined);
	assert.equal(byKey.later, 4);
	assert.equal(byKey.distance, 5.5);
	assert.equal(byKey.pages, 12);
	assert.equal(byKey.also, 1);
	assert.equal('mood' in byKey, false);
	const day = entry({ day: '2026-05-03', inlineFields: parsed.inline });
	assert.equal(readEntryHabit(day, 'habit', only({ sourceInlineFields: true })), 30);
	assert.equal(readEntryHabit(day, 'Run', only({ sourceInlineFields: true })), 1);
	assert.equal(readEntryHabit(day, 'done', only({ sourceInlineFields: true })), 0);
	assert.equal(readEntryHabit(day, 'noise', only({ sourceInlineFields: true })), null);
});

test('inline fields: frontmatter and fenced code are not read as the body', () => {
	const parsed = parseBodyHabits([
		'',
		'---',
		'run:: 99',
		'hidden: true',
		'---',
		'run:: 2',
		'```',
		'- [x] run',
		'read:: 50',
		'```',
		'~~~',
		'- [x] swim',
		'~~~',
		'- [x] walk',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['walk']);
	assert.deepEqual(parsed.inline, [{ key: 'run', value: 2 }]);
});

test('inline scan stays fast on a long line', () => {
	const line = `${'word '.repeat(4000)}run:: 3`;
	const t0 = performance.now();
	const parsed = parseBodyHabits(line);
	const brackets = parseBodyHabits(`[${'x'.repeat(8000)}`);
	assert.ok(performance.now() - t0 < 200, 'long line should stay linear');
	assert.equal(parsed.inline.length, 1);
	assert.equal(parsed.inline[0]?.value, 3);
	assert.ok(parsed.inline[0]?.key.endsWith('run'));
	assert.notEqual(parsed.inline[0]?.key, 'run');
	assert.deepEqual(brackets.inline, []);
});

test('indented code is skipped; nested list tasks still count', () => {
	const parsed = parseBodyHabits([
		'Some notes.',
		'',
		'    - [x] run',
		'    run:: 5',
		'\t- [x] hide',
		'\thidden:: 9',
		'- groceries',
		'  - [x] stretch',
		'    - [X] meditate',
		'',
		'    - [x] still nested',
		'Back to prose.',
		'    - [x] code again',
		'    after:: 1',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['stretch', 'meditate', 'still nested']);
	assert.deepEqual(parsed.inline, []);
});

test('HTML comments are skipped, including multi-line comments', () => {
	const parsed = parseBodyHabits([
		'<!-- - [x] run -->',
		'<!--',
		'run:: 7',
		'- [x] hide',
		'-->',
		'- [x] show <!--',
		'- [x] still hidden',
		'secret:: 3',
		'-->',
		'- [x] after',
		'keep:: 1 <!-- secret:: 9 -->',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['show', 'after']);
	assert.deepEqual(parsed.inline, [{ key: 'keep', value: 1 }]);
});

test('a fence indented under a list item is a code block', () => {
	const parsed = parseBodyHabits([
		'- item',
		'    ```',
		'    - [x] walk',
		'    ```',
	].join('\n'));
	assert.deepEqual(parsed.checked, []);
	assert.deepEqual(parsed.inline, []);
});

test('a tab-indented fence under a checked task hides its contents', () => {
	const parsed = parseBodyHabits([
		'- [x] run',
		'\t```',
		'\t- [x] walk',
		'\trun:: 3',
		'\t```',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['run']);
	assert.deepEqual(parsed.inline, []);
});

test('a tilde fence indented under a list item is a code block', () => {
	const parsed = parseBodyHabits([
		'- item',
		'    ~~~',
		'    - [x] walk',
		'    walk:: 1',
		'    ~~~',
	].join('\n'));
	assert.deepEqual(parsed.checked, []);
	assert.deepEqual(parsed.inline, []);
});

test('a fence under a nested list item is a code block', () => {
	const parsed = parseBodyHabits([
		'- item',
		'  - sub',
		'      ```',
		'      - [x] walk',
		'      ```',
	].join('\n'));
	assert.deepEqual(parsed.checked, []);
	assert.deepEqual(parsed.inline, []);
});

test('a 4-space fence under a checked task hides its contents', () => {
	const parsed = parseBodyHabits([
		'- [x] run',
		'    ```',
		'    - [x] walk',
		'    run:: 3',
		'    ```',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['run']);
	assert.deepEqual(parsed.inline, []);
});

test('an unclosed fence under a bullet ends at the next list item', () => {
	const parsed = parseBodyHabits([
		'- item',
		'    ```',
		'    - [x] walk',
		'- [x] run',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['run']);
});

test('an unclosed fence under an ordered item ends at the next item', () => {
	const parsed = parseBodyHabits([
		'1. item',
		'   ```',
		'   walk',
		'2. [x] run',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['run']);
});

test('a blank line does not end an unclosed fence inside a list item', () => {
	const parsed = parseBodyHabits([
		'- item',
		'    ```',
		'    code',
		'',
		'- [x] run',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['run']);
});

test('an unclosed fence inside a blockquoted list item ends with the item', () => {
	const parsed = parseBodyHabits([
		'> - item',
		'>   ```',
		'>   walk',
		'> - [x] run',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['run']);
});

test('an unclosed fence inside a list item ends at the following paragraph', () => {
	const parsed = parseBodyHabits([
		'- item',
		'    ```',
		'    walk',
		'text',
		'- [x] run',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['run']);
	assert.deepEqual(parsed.inline, []);
});

test('an unclosed fence inside a blockquote ends when the blockquote ends', () => {
	const parsed = parseBodyHabits([
		'> ```',
		'> - [x] walk',
		'- [x] run',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['run']);
});

test('a blockquote fence followed by an unquoted line ends the fence', () => {
	const parsed = parseBodyHabits([
		'> ```',
		'> - [x] walk',
		'outside',
		'- [x] run',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['run']);
	assert.deepEqual(parsed.inline, []);
});

test('a closing fence must be at least as long as the opening fence', () => {
	const parsed = parseBodyHabits([
		'````',
		'- [x] walk',
		'```',
		'- [x] still inside',
		'````',
		'- [x] run',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['run']);
	const tildes = parseBodyHabits([
		'~~~~',
		'- [x] walk',
		'~~~',
		'~~~~',
		'- [x] run',
	].join('\n'));
	assert.deepEqual(tildes.checked, ['run']);
});

test('an unclosed HTML comment does not hide the rest of the note', () => {
	const parsed = parseBodyHabits([
		'<!--',
		'- [x] run',
		'run:: 4',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['run']);
	assert.deepEqual(parsed.inline, [{ key: 'run', value: 4 }]);
	const sameLine = parseBodyHabits([
		'<!-- - [x] walk',
		'- [x] run',
	].join('\n'));
	assert.deepEqual(sameLine.checked, ['run']);
});

test('a top-level unclosed fence runs to the end of the note', () => {
	const open = parseBodyHabits([
		'```',
		'- [x] run',
		'run:: 3',
	].join('\n'));
	assert.deepEqual(open.checked, []);
	assert.deepEqual(open.inline, []);

	const closed = parseBodyHabits([
		'- item',
		'    ```',
		'    - [x] walk',
		'    ```',
		'- [x] run',
	].join('\n'));
	assert.deepEqual(closed.checked, ['run']);
});

test('a code fence inside a blockquote is still a fence', () => {
	const parsed = parseBodyHabits([
		'> ```',
		'> - [x] run',
		'> run:: 4',
		'> ```',
		'> - [x] kept',
		'> ~~~',
		'> - [x] also hidden',
		'> swim:: 2',
		'> ~~~',
		'> - [x] outside',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['kept', 'outside']);
	assert.deepEqual(parsed.inline, []);
});

test('a fully struck-through task does not count', () => {
	const parsed = parseBodyHabits([
		'- [x] ~~walk~~',
		'- [x] ~~Walk~~.',
		'- [x] ~~not today~~',
		'- [x] run',
		'- [x] walk ~~slowly~~',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['run', 'walk ~~slowly~~']);
	const day = entry({ day: '2026-05-09', checkedTasks: parsed.checked });
	assert.equal(readEntryHabit(day, 'walk', only({ sourceCheckboxes: true })), null);
	assert.equal(readEntryHabit(day, 'run', only({ sourceCheckboxes: true })), 1);
});

test('unbracketed inline keys keep spaces, the way Dataview reads a full line', () => {
	const field = (markdown: string) => parseBodyHabits(markdown).inline.map((f) => [f.key, f.value]);
	assert.deepEqual(field('morning run:: 5'), [['morning run', 5]]);
	assert.deepEqual(field('[morning run:: 8]'), [['morning run', 8]]);
	assert.deepEqual(field('(morning run:: 2)'), [['morning run', 2]]);
	assert.deepEqual(field('run:: 5'), [['run', 5]]);
	assert.equal(field('morning run:: 5').some(([key]) => key === 'run'), false);
	const day = entry({ day: '2026-05-10', inlineFields: [{ key: 'morning run', value: 5 }] });
	assert.equal(readEntryHabit(day, 'morning run', only({ sourceInlineFields: true })), 5);
	assert.equal(readEntryHabit(day, 'run', only({ sourceInlineFields: true })), null);
});

test('task text ignores trailing punctuation and a wikilink that is the whole task', () => {
	const parsed = parseBodyHabits([
		'- [x] run.',
		'- [x] read!',
		'- [x] [[Run]]',
		'- [x] [[Notes/Focus]].',
		'- [x] [[habits/Meditate|Sit]].',
	].join('\n'));
	assert.deepEqual(parsed.checked, ['run', 'read', 'Run', 'Focus', 'Meditate']);
	const day = entry({ day: '2026-05-11', checkedTasks: parsed.checked });
	assert.equal(readEntryHabit(day, 'run', only({ sourceCheckboxes: true })), 1);
	assert.equal(readEntryHabit(day, 'focus', only({ sourceCheckboxes: true })), 1);
	assert.equal(readEntryHabit(day, 'meditate', only({ sourceCheckboxes: true })), 1);
});

test('tags: #habit/name counts as done, and only when the source is on', () => {
	const day = entry({ day: '2026-05-04', tags: ['#habit/run', '#Habit/Read', 'habit/stretch', '#daily', '#run'] });
	assert.equal(readEntryHabit(day, 'run', only({ sourceTags: true })), 1);
	assert.equal(readEntryHabit(day, 'read', only({ sourceTags: true })), 1);
	assert.equal(readEntryHabit(day, 'stretch', only({ sourceTags: true })), 1);
	assert.equal(readEntryHabit(day, 'daily', only({ sourceTags: true })), null);
	// A bare #run is not the habit/name convention.
	assert.equal(readEntryHabit(day, 'run', only({ sourceTags: true, habitMappingText: '' })), 1);
	const bare = entry({ day: '2026-05-04', tags: ['#run'] });
	assert.equal(readEntryHabit(bare, 'run', only({ sourceTags: true })), null);
	assert.equal(readEntryHabit(day, 'run', OFF), null);
});

test('mappings: task text, inline key, and tag can point at a habit name', () => {
	const mappings = parseMappingText([
		'# comment',
		'checkbox | Morning run | run',
		'inline | distance | run',
		'tag | #exercise | run',
		'tasks | focus | focus',
		'field | pages | read',
		'tags | habit/jog | jogging',
		'not a mapping',
	].join('\n'));
	assert.deepEqual(mappings, [
		{ source: 'checkbox', from: 'Morning run', to: 'run' },
		{ source: 'inline', from: 'distance', to: 'run' },
		{ source: 'tag', from: '#exercise', to: 'run' },
		{ source: 'checkbox', from: 'focus', to: 'focus' },
		{ source: 'inline', from: 'pages', to: 'read' },
		{ source: 'tag', from: 'habit/jog', to: 'jogging' },
	]);
	assert.equal(formatMappingText(mappings).split('\n')[0], 'checkbox | Morning run | run');

	const day = entry({
		day: '2026-05-05',
		checkedTasks: ['Morning run', 'focus'],
		inlineFields: [{ key: 'distance', value: 12 }, { key: 'pages', value: 8 }],
		tags: ['#exercise', '#habit/jog'],
	});
	const mappingText = formatMappingText(mappings);
	const sources: HabitSourceSettings = { ...ON, habitMappingText: mappingText };
	// Inline is ahead of a checked task and a tag, so distance wins over the other run signals.
	assert.equal(readEntryHabit(day, 'run', sources), 12);
	assert.equal(readEntryHabit(day, 'read', only({ sourceInlineFields: true, habitMappingText: mappingText })), 8);
	assert.equal(readEntryHabit(day, 'focus', only({ sourceCheckboxes: true, habitMappingText: mappingText })), 1);
	// A mapped tag no longer also fills the habit named by the convention.
	assert.equal(readEntryHabit(day, 'jogging', only({ sourceTags: true, habitMappingText: mappingText })), 1);
	assert.equal(readEntryHabit(day, 'jog', only({ sourceTags: true, habitMappingText: mappingText })), null);
	// The task text is claimed by the mapping, so it does not also fill a habit named "Morning run".
	assert.equal(readEntryHabit(day, 'Morning run', only({ sourceCheckboxes: true, habitMappingText: mappingText })), null);
});

test('dedupe: frontmatter and body on the same day count once, frontmatter wins', () => {
	const day = entry({
		day: '2026-05-06',
		frontmatter: { run: 30 },
		checkedTasks: ['run', 'run'],
		inlineFields: [{ key: 'run', value: 10 }],
		tags: ['#habit/run', '#habit/run'],
	});
	assert.equal(readEntryHabit(day, 'run', ON), 30);
	// No frontmatter: the inline number wins over the checkbox and the tag. Not 10 + 1 + 1.
	const body = entry({
		day: '2026-05-06',
		checkedTasks: ['run'],
		inlineFields: [{ key: 'run', value: 10 }],
		tags: ['#habit/run'],
	});
	assert.equal(readEntryHabit(body, 'run', ON), 10);
	assert.equal(readEntryHabit(body, 'run', only({ sourceCheckboxes: true, sourceTags: true })), 1);
	// Explicit 0 from an inline field is "not done", and the checkbox does not override it.
	const missed = entry({
		day: '2026-05-06',
		inlineFields: [{ key: 'run', value: 0 }],
		checkedTasks: ['run'],
		tags: ['#habit/run'],
	});
	assert.equal(readEntryHabit(missed, 'run', ON), 0);
	// Frontmatter false wins over a checked task.
	const fmFalse = entry({ day: '2026-05-06', frontmatter: { Run: false }, checkedTasks: ['run'] });
	assert.equal(readEntryHabit(fmFalse, 'run', ON), 0);
	// Sources that are off do not contribute, and they do not change a frontmatter value.
	assert.equal(readEntryHabit(day, 'run', OFF), 30);
	assert.equal(readEntryHabit(body, 'run', OFF), null);
});

test('dedupe: a second note for the same day is ignored, not added', () => {
	const short = entry({ path: 'Daily/2026-05-07.md', day: '2026-05-07', frontmatter: { run: 2 }, checkedTasks: ['run'] });
	const long = entry({ path: 'Daily/2026/2026-05-07.md', day: '2026-05-07', frontmatter: { run: 100 }, checkedTasks: ['run'], tags: ['#habit/run'] });
	const index = dedupeByDay([long, short]);
	const data = habitValues(index, ['run'], ON);
	assert.equal(data.get('run')?.get('2026-05-07'), 2);
});

test('habit sources: about 3000 daily notes resolve quickly', () => {
	const t0 = performance.now();
	const byDay = new Map<string, DailyEntry>();
	for (let i = 0; i < 3000; i++) {
		const day = addDays('2018-01-01', i);
		const markdown = [
			'---',
			i % 10 === 0 ? 'run: 5' : 'mood: ok',
			'---',
			i % 2 === 0 ? '- [x] meditate' : '- [ ] meditate',
			'- [ ] stretch',
			i % 3 === 0 ? `read:: ${i % 4}` : 'note::',
			'A quiet day with no extra markers. '.repeat(8),
			'```',
			'- [x] run',
			'read:: 99',
			'```',
			i % 5 === 0 ? '#habit/stretch' : '#daily',
		].join('\n');
		const body = parseBodyHabits(markdown);
		byDay.set(day, entry({
			day,
			frontmatter: i % 10 === 0 ? { run: 5 } : { mood: 'ok' },
			tags: i % 5 === 0 ? ['#habit/stretch'] : ['#daily'],
			checkedTasks: body.checked,
			inlineFields: body.inline,
		}));
	}
	const data = habitValues({ byDay, duplicates: [] }, ['run', 'meditate', 'read', 'stretch'], ON);
	const ms = performance.now() - t0;
	assert.equal(data.get('run')?.size, 300);
	assert.equal(data.get('meditate')?.size, 1500);
	assert.equal(data.get('read')?.size, 1000);
	assert.equal(data.get('stretch')?.size, 600);
	const first = '2018-01-01';
	assert.equal(data.get('run')?.get(first), 5);
	assert.equal(data.get('meditate')?.get(first), 1);
	assert.equal(data.get('read')?.get(first), 0);
	assert.equal(data.get('stretch')?.get(first), 1);
	// The checked "run" inside the code fence must not fill days that have no frontmatter.
	assert.equal(data.get('run')?.has(addDays(first, 1)), false);
	assert.equal(data.get('meditate')?.has(addDays(first, 1)), false);
	assert.ok(ms < 1000, `3000 notes took ${ms.toFixed(0)}ms`);
});

test('settings: extra sources default off, and mappings are cleaned', () => {
	const D: PlainSettings = {
		sourceMode: 'auto', customFolder: '', customFormat: 'YYYY-MM-DD', defaultHabit: '', weekStart: 1, palette: 'accent',
		exportFolder: 'Streakwise exports', proHintDismissed: false,
		sourceCheckboxes: false, sourceInlineFields: false, sourceTags: false, habitMappingText: '',
	};
	assert.deepEqual(sanitizeSettings({}, D), D);
	const draft = 'checkbox | Morning run | run\nnope | a\ntag | #exercise | run\n';
	const cleaned = sanitizeSettings({
		sourceCheckboxes: true,
		sourceInlineFields: 'yes',
		sourceTags: false,
		habitMappingText: draft,
	}, D);
	assert.equal(cleaned.sourceCheckboxes, true);
	assert.equal(cleaned.sourceInlineFields, false);
	// A half-written line is kept. Reading habits ignores it.
	assert.equal(cleaned.habitMappingText, draft);
	assert.equal(readEntryHabit(entry({ day: '2026-05-08', checkedTasks: ['Morning run'] }), 'run', { ...ON, habitMappingText: cleaned.habitMappingText }), 1);
	const fromArray = sanitizeSettings({
		habitMappings: [
			{ source: 'inline', from: ' distance ', to: ' run ' },
			{ source: 'nope', from: 'a', to: 'b' },
			'bad',
		],
	}, D);
	assert.equal(fromArray.habitMappingText, 'inline | distance | run');
});

test('settings tab lists each extra source', () => {
	const plugin = {
		settings: {
			sourceMode: 'custom', customFolder: 'Daily', customFormat: 'YYYY-MM-DD', defaultHabit: '', weekStart: 1, palette: 'accent',
			exportFolder: 'x', proHintDismissed: false, sourceCheckboxes: false, sourceInlineFields: false, sourceTags: false, habitMappingText: '',
			license: {},
		},
		license: { isConfigured: () => false, isPro: () => false, graceDaysLeft: () => 0, state: {} },
		keyStore: { kind: 'keychain' },
		deviceCode: '',
		deviceLabel: '',
		saveSettings: async () => {},
		refreshAfterSettings: () => {},
	};
	const tab = new StreakwiseSettingTab({} as never, plugin as never);
	const groups = tab.getSettingDefinitions() as { heading?: string; items?: { name?: string }[] }[];
	const names = groups.find((g) => g.heading === 'Habit sources')?.items?.map((i) => i.name);
	assert.deepEqual(names, ['How a value is chosen', 'Task checkboxes', 'Inline fields', 'Tags', 'Habit mappings']);
});

test('index: body read attaches checked tasks and inline fields, and skips unchecked tasks', async () => {
	const note = new TFile();
	const text = '---\nrun: 4\n---\n- [x] read\n- [ ] run\nhabit:: 30\n#habit/stretch\n';
	Object.assign(note, { path: 'Daily/2026-01-02.md', extension: 'md', stat: { mtime: 5, ctime: 5, size: text.length } });
	const folder = new TFolder();
	Object.assign(folder, { path: 'Daily', children: [note] });
	let reads = 0;
	const app = {
		vault: {
			getAbstractFileByPath: () => folder,
			getRoot: () => folder,
			cachedRead: async () => { reads++; return text; },
		},
		metadataCache: {
			getFileCache: () => ({ frontmatter: { run: 4 }, tags: [{ tag: '#habit/stretch' }, { tag: '' }] }),
		},
	};
	const index = new DailyNoteIndex(app as never);
	const source = { folder: 'Daily', format: 'YYYY-MM-DD', origin: 'Streakwise settings' as const };
	assert.equal(index.bodiesReady(source), false);
	await index.hydrate(source);
	await index.hydrate(source);
	assert.equal(reads, 1);
	const got = [...index.get(source).byDay.values()];
	assert.equal(got.length, 1);
	assert.deepEqual(got[0]?.checkedTasks, ['read']);
	assert.deepEqual(got[0]?.inlineFields, [{ key: 'habit', value: 30 }]);
	assert.deepEqual(got[0]?.tags, ['#habit/stretch']);
	assert.equal(got[0]?.frontmatter?.run, 4);
	assert.equal(index.bodiesReady(source), true);
	const values = habitValues(index.get(source), ['run', 'read', 'habit', 'stretch'], ON);
	// The test double for moment reports every date as 2026-10-21.
	assert.equal(values.get('run')?.get('2026-10-21'), 4);
	assert.equal(values.get('read')?.get('2026-10-21'), 1);
	assert.equal(values.get('habit')?.get('2026-10-21'), 30);
	assert.equal(values.get('stretch')?.get('2026-10-21'), 1);
});
