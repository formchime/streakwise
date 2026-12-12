import { Setting } from 'obsidian';
import { HabitSourceSettings } from '../core/habitSources';

/** One settings row, same shape as the rows in the settings tab. */
export interface SettingRow {
	name: string;
	desc?: string;
	render?: (setting: Setting) => void;
}

function toggleRow(
	name: string,
	desc: string,
	current: boolean,
	apply: (change: (s: HabitSourceSettings) => void) => void,
	write: (s: HabitSourceSettings, on: boolean) => void,
): SettingRow {
	return {
		name,
		desc,
		render: (st) => {
			st.addDropdown((d) => d
				.addOption('off', 'Off')
				.addOption('on', 'On')
				.setValue(current ? 'on' : 'off')
				.onChange((v) => { apply((x) => { write(x, v === 'on'); }); }));
		},
	};
}

/**
 * Toggles and mappings for habit sources other than frontmatter.
 * These rows are part of the free plugin: they do not check a license.
 */
export function habitSourceRows(
	sources: HabitSourceSettings,
	apply: (change: (s: HabitSourceSettings) => void) => void,
): SettingRow[] {
	return [
		{
			name: 'How a value is chosen',
			desc: 'Frontmatter is always read. Task checkboxes, inline fields, and tags stay off until you turn them on. '
				+ 'When the same habit is recorded more than once on a day, it counts once: frontmatter, then an inline field, then a checked task, then a tag.',
		},
		toggleRow(
			'Task checkboxes',
			'A checked task counts as done when its text is the habit name. An unchecked task does not count. For example, - [x] run.',
			sources.sourceCheckboxes === true,
			apply,
			(s, on) => { s.sourceCheckboxes = on; },
		),
		toggleRow(
			'Inline fields',
			'A key:: value pair in the note body. Numbers work the same way as in frontmatter, for example run:: 30 or habit:: true.',
			sources.sourceInlineFields === true,
			apply,
			(s, on) => { s.sourceInlineFields = on; },
		),
		toggleRow(
			'Tags',
			'The tag #habit/name in a daily note counts as done. For example, #habit/run. Other tags count only when you map them.',
			sources.sourceTags === true,
			apply,
			(s, on) => { s.sourceTags = on; },
		),
		{
			name: 'Habit mappings',
			desc: 'Send a task, an inline key, or a tag to a habit name. One mapping per line: checkbox | morning run | run',
			render: (st) => {
				st.settingEl.addClass('sw-mappings');
				st.addTextArea((t) => {
					t.setPlaceholder('Checkbox | morning run | run')
						.setValue(sources.habitMappingText ?? '')
						.onChange((v) => { apply((x) => { x.habitMappingText = v; }); });
					t.inputEl.rows = 6;
				});
			},
		},
	];
}
