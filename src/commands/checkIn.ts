import { Notice } from 'obsidian';
import type StreakwisePlugin from '../main';
import { todayKey } from '../obsidian/time';
import { resolveDailySource } from '../obsidian/dataSource';
import { habitValues } from '../core/habitSources';
import { CLASSIC_RULE } from '../core/rules';
import { planCheckIn } from '../core/checkIn';
import { habitLabel, discoverProperties } from '../core/discover';
import { writeHabitCheckInOrNotice } from '../obsidian/checkIn';
import { CheckInAmountModal, HabitPickerModal } from '../ui/modals';
import { OBSIDIAN_BUNDLE_URL, renderMilestoneNotice, shouldShowMilestoneOffer } from '../upgradeUi';

/** Check in the default habit, or ask which habit when none is set. */
export async function checkInToday(plugin: StreakwisePlugin, habit?: string): Promise<void> {
	const s = plugin.settings;
	const source = resolveDailySource(plugin.app, s);
	const index = plugin.dailyIndex.get(source);
	const today = todayKey();
	const name = (habit ?? s.defaultHabit).trim();
	if (!name) {
		const found = discoverProperties(index);
		if (found.length === 1 && found[0]) {
			await checkInToday(plugin, found[0].name);
			return;
		}
		if (found.length > 1) {
			new HabitPickerModal(plugin.app, found, (picked) => { void checkInToday(plugin, picked); }, 'check in').open();
			return;
		}
		new Notice('Set a default habit in Streakwise settings, then check in.');
		return;
	}

	const data = habitValues(index, [name], {
		sourceCheckboxes: s.sourceCheckboxes,
		sourceInlineFields: s.sourceInlineFields,
		sourceTags: s.sourceTags,
		habitMappingText: s.habitMappingText ?? '',
	});
	const values = data.get(name) ?? new Map<string, number>();
	const plan = planCheckIn(values, today, CLASSIC_RULE, habitLabel(name));
	const path = index.byDay.get(today)?.path;

	const write = async (value: boolean | number) => {
		const ok = await writeHabitCheckInOrNotice(plugin.app, {
			habit: name, day: today, existingPath: path, source, value,
		});
		if (ok) {
			new Notice(value === false ? `Cleared ${habitLabel(name)} for today` : `Checked in ${habitLabel(name)}`);
			if (!FREE_BUILD && value !== false && !plugin.license.isPro() && plugin.license.isConfigured()) {
				plugin.settings.freeUseCount = (plugin.settings.freeUseCount ?? 0) + 1;
				if (shouldShowMilestoneOffer({
					isPro: false,
					dismissed: plugin.settings.milestoneOfferDismissed,
					freeUseCount: plugin.settings.freeUseCount,
					threshold: 3,
				})) {
					plugin.settings.milestoneOfferDismissed = true;
					const frag = createFragment();
					let mNotice: Notice | undefined;
					renderMilestoneNotice(frag, {
						text: "3 habit check-ins logged with Streakwise! Pro unlocks flexible streaks, freezes, month/quarter views, multiple habits & PNG/CSV export — US$12 once, or all 6 FormChime plugins for US$39.",
						proLabel: 'Get Streakwise Pro',
					}, {
						openPro: () => { mNotice?.hide(); plugin.openSettings(); },
						openBundle: () => { mNotice?.hide(); window.open(OBSIDIAN_BUNDLE_URL); },
						dismiss: () => { mNotice?.hide(); },
					});
					mNotice = new Notice(frag, 14000);
				}
				void plugin.saveSettings();
			}
		}
	};

	if (plan.done) {
		await write(false);
		return;
	}
	if (plan.numeric) {
		new CheckInAmountModal(plugin.app, name, plan.suggestedAmount, (amount) => { void write(amount); }).open();
		return;
	}
	await write(true);
}
