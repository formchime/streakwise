import { PALETTES, Palette } from './blockConfig';
import { WeekStart, isValidKey } from './dates';
import { HabitSourceSettings, sanitizeMappingText } from './habitSources';

/** Plain (non-license) settings as stored in data.json. */
export interface PlainSettings extends HabitSourceSettings {
	sourceMode: 'auto' | 'custom';
	customFolder: string;
	customFormat: string;
	defaultHabit: string;
	weekStart: WeekStart;
	palette: Palette;
	exportFolder: string;
	/** The quiet Pro line under free heatmaps was closed (never shown again). */
	proHintDismissed: boolean;
	/** The streak-freeze tip under a reset free streak was closed (never shown again). Optional so older literals still type-check. */
	streakSaveHintDismissed?: boolean;
	/** Highest streak milestone whose Pro line was closed. That milestone does not return. */
	proMilestoneDismissed?: number;
	/** YYYY-MM-DD. Milestone lines stay hidden until this day. Empty when there is no cooldown. */
	proMilestoneCooldownUntil?: string;
}

const str = (v: unknown, fallback: string): string => (typeof v === 'string' ? v : fallback);
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const nonNegInt = (v: unknown, fallback: number): number =>
	(typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100_000 ? v : fallback);
const dayOrEmpty = (v: unknown, fallback: string): string =>
	(typeof v === 'string' && (v === '' || isValidKey(v)) ? v : fallback);

/**
 * S-25: data.json can be hand-edited or written by another version.
 * Coerce what is unambiguous ("1" -> 1, "Blue" -> "blue"), otherwise fall back to the default,
 * so a bad value never leaves blocks blank.
 */
export function sanitizeSettings(raw: Record<string, unknown>, defaults: PlainSettings): PlainSettings {
	const ws = typeof raw.weekStart === 'string' && raw.weekStart.trim() !== '' ? Number(raw.weekStart.trim()) : raw.weekStart;
	const pal = typeof raw.palette === 'string' ? raw.palette.trim().toLowerCase() : '';
	const mode = typeof raw.sourceMode === 'string' ? raw.sourceMode.trim().toLowerCase() : '';
	const fmt = str(raw.customFormat, defaults.customFormat).trim();
	return {
		sourceMode: mode === 'auto' || mode === 'custom' ? mode : defaults.sourceMode,
		customFolder: str(raw.customFolder, defaults.customFolder),
		customFormat: fmt || defaults.customFormat,
		defaultHabit: str(raw.defaultHabit, defaults.defaultHabit).trim(),
		weekStart: ws === 0 || ws === 1 ? ws : defaults.weekStart,
		palette: (PALETTES as readonly string[]).includes(pal) ? pal as Palette : defaults.palette,
		exportFolder: str(raw.exportFolder, defaults.exportFolder).trim() || defaults.exportFolder,
		proHintDismissed: typeof raw.proHintDismissed === 'boolean' ? raw.proHintDismissed : defaults.proHintDismissed,
		// Only present when the defaults carry it (the plugin's always do), so older callers see the same shape.
		...(defaults.streakSaveHintDismissed !== undefined
			? { streakSaveHintDismissed: typeof raw.streakSaveHintDismissed === 'boolean' ? raw.streakSaveHintDismissed : defaults.streakSaveHintDismissed }
			: {}),
		...(defaults.proMilestoneDismissed !== undefined
			? { proMilestoneDismissed: nonNegInt(raw.proMilestoneDismissed, defaults.proMilestoneDismissed) }
			: {}),
		...(defaults.proMilestoneCooldownUntil !== undefined
			? { proMilestoneCooldownUntil: dayOrEmpty(raw.proMilestoneCooldownUntil, defaults.proMilestoneCooldownUntil) }
			: {}),
		sourceCheckboxes: bool(raw.sourceCheckboxes, defaults.sourceCheckboxes),
		sourceInlineFields: bool(raw.sourceInlineFields, defaults.sourceInlineFields),
		sourceTags: bool(raw.sourceTags, defaults.sourceTags),
		habitMappingText: sanitizeMappingText(
			raw.habitMappingText !== undefined ? raw.habitMappingText : raw.habitMappings,
			defaults.habitMappingText,
		),
	};
}
