import { App, PluginSettingTab, Setting } from 'obsidian';
import type StreakwisePlugin from './main';
import { EMPTY_LICENSE, LicenseCache } from './license/types';
import { CHECKOUT_URL, HttpGetJson } from './license/checkout';
import { BuyGate } from './license/buyGate';
import { ConsentState, openCheckoutIfConsented } from './license/consent';
import { BUNDLE_MENTION, BUNDLE_URL, appendBundleMention, buildConsentBlock } from './license/consentUi';
import { Notice } from 'obsidian';
import { PRODUCT_URL, appendExternalLink } from './ui/proOffer';
import { appendBundleButton, renderComparisonTable, renderLicenseFeedback } from './upgradeUi';
import { obsidianHttpGetJson } from './license/obsidianHttp';
import { PALETTES, Palette } from './core/blockConfig';
import { WeekStart } from './core/dates';
import { moreDays } from './core/plural';
import { SourceSettings, resolveDailySource } from './obsidian/dataSource';
import { renderLegendSwatches } from './obsidian/renderSvg';
import { hasDeclarativeSettings } from './settingsCompat';
import { createProScroll } from './ui/scrollToPro';
import { HabitSourceSettings, DEFAULT_HABIT_SOURCES } from './core/habitSources';
import { habitSourceRows } from './ui/habitSourceSettings';

export interface StreakwiseSettings extends SourceSettings, HabitSourceSettings {
	defaultHabit: string;
	weekStart: WeekStart;
	palette: Palette;
	exportFolder: string;
	proHintDismissed: boolean;
	freeUseCount: number;
	milestoneOfferDismissed: boolean;
	streakSaveHintDismissed: boolean;
	/** Highest closed streak milestone (7, 30, 100, 365). 0 when none has been closed. */
	proMilestoneDismissed: number;
	/** Day the milestone cooldown ends (YYYY-MM-DD), or empty. */
	proMilestoneCooldownUntil: string;
	license: LicenseCache;
}

export const DEFAULT_SETTINGS: StreakwiseSettings = {
	sourceMode: 'auto',
	customFolder: '',
	customFormat: 'YYYY-MM-DD',
	defaultHabit: '',
	weekStart: 1,
	palette: 'accent',
	exportFolder: 'Streakwise exports',
	proHintDismissed: false,
	freeUseCount: 0,
	milestoneOfferDismissed: false,
	streakSaveHintDismissed: false,
	proMilestoneDismissed: 0,
	proMilestoneCooldownUntil: '',
	sourceCheckboxes: DEFAULT_HABIT_SOURCES.sourceCheckboxes,
	sourceInlineFields: DEFAULT_HABIT_SOURCES.sourceInlineFields,
	sourceTags: DEFAULT_HABIT_SOURCES.sourceTags,
	habitMappingText: '',
	license: { ...EMPTY_LICENSE },
};

/**
 * One settings row, shared by both renderers so they cannot drift:
 * - Obsidian 1.13+: returned from getSettingDefinitions() (declarative, indexed by settings search).
 * - Older Obsidian: drawn imperatively by display().
 * Typed locally because the bundled obsidian.d.ts (1.12.x) predates the declarative API.
 */
interface Row {
	name: string;
	desc?: string;
	render?: (setting: Setting) => void;
	/** Declarative `visible` predicate (1.13+); display() applies it by hiding the row. */
	visible?: () => boolean;
}
interface Section {
	heading: string;
	rows: Row[];
}
/** Minimal shapes of Obsidian 1.13's SettingDefinitionItem we produce. */
interface RowDefinition {
	name: string;
	desc?: string;
	render?: (setting: Setting) => void;
	visible?: () => boolean;
}
interface GroupDefinition {
	type: 'group';
	heading: string;
	items: RowDefinition[];
}

export class StreakwiseSettingTab extends PluginSettingTab {
	private keyDraft = '';
	/** Region GET; overridable in tests. */
	regionGet: HttpGetJson | null = null;
	private buyGate: BuyGate | null = null;
	/** Legacy display() path: the drawn Buy row, toggled directly when the region is known. */
	private legacyBuyEl: HTMLElement | null = null;
	/** Legacy display() path: the "couldn't check your region" note row. */
	private legacyRegionNoteEl: HTMLElement | null = null;
	/** Legacy display() path: the "Checking region…" row. */
	private legacyCheckingEl: HTMLElement | null = null;

	constructor(app: App, private plugin: StreakwisePlugin) {
		super(app, plugin);
	}

	private readonly proScroll = createProScroll();

	/** After the upgrade command (or the free hint) opens settings, scroll to the Pro section. */
	scheduleScrollToPro() {
		this.proScroll.schedule(() => this.containerEl);
	}

	/** Drop pending scroll retries when the tab hides or the plugin unloads. */
	cancelScrollToPro() {
		this.proScroll.cancel();
	}

	private buyVisible(): boolean {
		return this.buyGate?.visible() ?? false;
	}

	/** Purchase consent; recreated (unchecked) every time the Pro panel is drawn, never saved. */
	private consent: ConsentState | null = null;

	/**
	 * Buy Pro click handler: refuses (returns false) unless the consent box is checked.
	 * Assigned only inside the !FREE_BUILD block (`declare`: no field is emitted), so the free bundle has none of it.
	 */
	declare openCheckout?: () => boolean;

	private regionChecking(): boolean {
		return (this.buyGate?.current ?? 'unknown') === 'unknown';
	}

	private regionFailed(): boolean {
		return this.buyGate?.failed() ?? false;
	}

	/** Region known: re-evaluate visibility. 1.13+: refreshDomState() (or update()); legacy: toggle the row. */
	private onRegionSettled() {
		if (hasDeclarativeSettings(PluginSettingTab.prototype)) {
			const self = this as unknown as { refreshDomState?: () => void };
			if (typeof self.refreshDomState === 'function') self.refreshDomState();
			else this.refresh();
		} else if (this.legacyBuyEl) {
			if (this.buyVisible()) this.legacyBuyEl.show(); else this.legacyBuyEl.hide();
		}
		if (!hasDeclarativeSettings(PluginSettingTab.prototype) && this.legacyRegionNoteEl) {
			if (this.regionFailed()) this.legacyRegionNoteEl.show(); else this.legacyRegionNoteEl.hide();
		}
		if (!hasDeclarativeSettings(PluginSettingTab.prototype) && this.legacyCheckingEl) {
			if (this.regionChecking()) this.legacyCheckingEl.show(); else this.legacyCheckingEl.hide();
		}
	}

	hide(): void {
		this.cancelScrollToPro();
		// Next time the tab opens, check the region again.
		this.buyGate?.reset();
		this.legacyBuyEl = null;
		this.legacyRegionNoteEl = null;
		this.legacyCheckingEl = null;
		this.consent = null;
		super.hide();
	}

	/** Re-render: declarative tabs must use the base update(); display() is bypassed on 1.13+. */
	private refresh() {
		if (hasDeclarativeSettings(PluginSettingTab.prototype)) {
			(PluginSettingTab.prototype as unknown as { update: (this: PluginSettingTab) => void }).update.call(this);
		} else {
			this.display();
		}
	}

	// Named applyChange, not update: on 1.13+ the base class owns update() and calls it from addSettingTab().
	private async applyChange(change: (s: StreakwiseSettings) => void, redisplay = false) {
		change(this.plugin.settings);
		await this.plugin.saveSettings();
		this.plugin.refreshAfterSettings();
		if (redisplay) this.refresh();
	}

	/** Obsidian 1.13+: settings render declaratively and appear in the global settings search. */
	getSettingDefinitions(): GroupDefinition[] {
		return this.sections().map((sec) => ({
			type: 'group',
			heading: sec.heading,
			items: sec.rows.map((r) => {
				const def: RowDefinition = { name: r.name };
				if (r.desc !== undefined) def.desc = r.desc;
				if (r.render) def.render = r.render;
				if (r.visible) def.visible = r.visible;
				return def;
			}),
		}));
	}

	/** Obsidian < 1.13: imperative fallback built from the same rows. */
	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		for (const sec of this.sections()) {
			const heading = new Setting(containerEl).setName(sec.heading).setHeading();
			if (sec.heading === 'Pro license' || sec.heading === 'Pro') heading.settingEl.addClass('sw-pro-section');
			for (const r of sec.rows) {
				const setting = new Setting(containerEl).setName(r.name);
				if (r.desc !== undefined) setting.setDesc(r.desc);
				r.render?.(setting);
				if (r.visible && !r.visible()) setting.settingEl.hide();
			}
		}
	}

	private sections(): Section[] {
		const s = this.plugin.settings;
		const detected = resolveDailySource(this.app, s);
		const display: Row[] = [
			{
				name: 'Default habit',
				desc: 'Habit used when a block has no "habits:" line. It matches a frontmatter property, and a task, inline field, or tag when that source is on.',
				render: (st) => { st.addText((t) => t.setPlaceholder('Exercise').setValue(s.defaultHabit)
					.onChange((v) => { void this.applyChange((x) => { x.defaultHabit = v.trim(); }); })); },
			},
			{
				name: 'Week starts on',
				desc: 'First row of the yearly heatmap. A block can override it with "weekstart:".',
				render: (st) => { st.addDropdown((d) => d.addOption('1', 'Monday').addOption('0', 'Sunday')
					.setValue(String(s.weekStart))
					.onChange((v) => { void this.applyChange((x) => { x.weekStart = v === '0' ? 0 : 1; }); })); },
			},
			{
				name: 'Colors',
				desc: 'Accent follows your theme. A block can override it with "colors:".',
				render: (st) => {
					const preview = st.controlEl.createDiv({ cls: 'sw-swatch-preview', attr: { 'aria-hidden': 'true' } });
					const drawPreview = (p: Palette) => {
						preview.empty();
						preview.appendChild(renderLegendSwatches(p));
					};
					drawPreview(s.palette);
					st.addDropdown((d) => {
						for (const p of PALETTES) d.addOption(p, p === 'accent' ? 'Accent (follow theme)' : p.charAt(0).toUpperCase() + p.slice(1));
						d.setValue(s.palette).onChange((v) => {
							drawPreview(v as Palette);
							void this.applyChange((x) => { x.palette = v as Palette; });
						});
					});
				},
			},
		];
		// PNG export is Pro-only; the free build has no export, so no setting either.
		if (!FREE_BUILD && this.plugin.license.isConfigured()) {
			display.push({
				name: 'PNG export folder',
				desc: 'Pro. Exported images, CSV files and summaries are saved inside your vault.',
				render: (st) => { st.addText((t) => t.setValue(s.exportFolder)
					.onChange((v) => { void this.applyChange((x) => { x.exportFolder = v.trim(); }); })); },
			});
		}
		return [
			{
				heading: 'Daily notes',
				rows: [
					{
						name: 'Daily notes location',
						desc: `Using ${detected.origin}: folder "${detected.folder || '/'}", format ${detected.format}.`,
						render: (st) => { st.addDropdown((d) => d
							.addOption('auto', 'Follow the daily notes or periodic notes plugin')
							.addOption('custom', 'Custom')
							.setValue(s.sourceMode)
							.onChange((v) => { void this.applyChange((x) => { x.sourceMode = v as 'auto' | 'custom'; }, true); })); },
					},
					{
						name: 'Custom folder',
						desc: 'Used with the custom location, or when no daily notes plugin is enabled.',
						render: (st) => { st.addText((t) => t.setPlaceholder('Journal/daily').setValue(s.customFolder)
							.onChange((v) => { void this.applyChange((x) => { x.customFolder = v; }); })); },
					},
					{
						name: 'Custom date format',
						desc: 'Moment.js format of the note name, for example YYYY-MM-DD, or YYYY/MM/YYYY-MM-DD for notes in year/month folders.',
						render: (st) => { st.addText((t) => t.setPlaceholder('YYYY-MM-DD').setValue(s.customFormat)
							.onChange((v) => { void this.applyChange((x) => { x.customFormat = v; }); })); },
					},
				],
			},
			{
				heading: 'Habit sources',
				rows: habitSourceRows(s, (change) => { void this.applyChange((x) => { change(x); }); }),
			},
			{ heading: 'Display', rows: display },
			this.licenseSection(),
		];
	}

	private licenseSection(): Section {
		const lic = this.plugin.license;
		// Explicit block (not just an early return) so esbuild drops this code from FREE_BUILD bundles.
		if (!FREE_BUILD && lic.isConfigured()) {
			this.keyDraft = lic.state.key;
			const status = lic.isPro()
				? `Pro is active. Works offline for ${moreDays(lic.graceDaysLeft())}.`
				: lic.state.status === 'invalid' ? 'Pro is locked: this key isn\'t active.' : 'You\'re on the free version (yearly heatmap and daily streak, one habit per block).';
			const needsBuy = !lic.isPro();
			// Referenced only inside this !FREE_BUILD block so the free bundle has no network code.
			this.openCheckout = () => !!this.consent && openCheckoutIfConsented(this.consent, CHECKOUT_URL, (u) => { window.open(u); });
			const gate = this.buyGate ?? (this.buyGate = new BuyGate(this.regionGet ?? obsidianHttpGetJson));
			const rows: Row[] = [{
				name: 'Status',
				desc: lic.state.message ? `${status} ${lic.state.message}` : status,
				// The region check starts only when the Pro panel is actually drawn (never during search indexing).
				render: needsBuy ? () => { void gate.ensure(() => this.onRegionSettled()); } : undefined,
			}];
			// m-01: a user who already has a key (e.g. device released) needs Activate first; Buy Pro goes below it.
			const keyFirst = !!lic.state.key;
			if (needsBuy) {
				rows.push({
					name: 'Free vs Pro',
					render: (st) => {
						const infoEl = (st as unknown as { infoEl?: HTMLElement }).infoEl ?? st.settingEl;
						renderComparisonTable(infoEl, {
							proTitle: 'Streakwise Pro (US$12 once)',
							freeItems: [
								'Yearly habit heatmap & daily streaks',
								'1 habit per code block',
								'Daily note check-in command & bar',
								'Desktop & mobile, works offline',
							],
							proItems: [
								'Flexible streaks (weekly goal, weekdays, rest days, 2 freezes/month)',
								'Month, week, quarter & year-to-date views',
								'Multiple habits per code block',
								'PNG & CSV export',
							],
						});
					},
				});
			}
			const buyRows: Row[] = [];
			if (needsBuy) {
				// S-34: hidden until the region is known; shown if the request fails; hidden if blocked.
				// The bundle sentence stays on this row so it hides with Buy (Pro already on, or region blocked).
				const buyBase = 'Flexible streaks (weekly goal, weekdays only, rest days, freezes), month, week, quarter and YTD views, several habits per block, PNG export, and CSV export. '
					+ 'US$12 once (plus tax), all future updates, 5 devices, 14-day refund; not available in Japan (see README).';
				buyRows.push({
					name: 'Get Streakwise Pro',
					desc: `${buyBase} ${BUNDLE_MENTION} ${BUNDLE_URL} ${PRODUCT_URL}`,
					visible: () => this.buyVisible(),
					render: (st) => {
						const consent = this.consent = new ConsentState();
						const infoEl = (st as unknown as { infoEl?: HTMLElement }).infoEl ?? st.settingEl;
						const openUrl = (u: string) => { window.open(u); };
						// setDesc already wrote the plain sentence. Replace that description so the sentence is one link.
						const descEl = (st as unknown as { descEl?: HTMLElement }).descEl
							?? infoEl.querySelector<HTMLElement>('.setting-item-description');
						if (descEl) {
							descEl.empty();
							descEl.appendText(`${buyBase} `);
							appendBundleMention(descEl, openUrl);
							descEl.appendText(' ');
							appendExternalLink(descEl, 'Product page', PRODUCT_URL, openUrl);
						} else {
							const mention = infoEl.createDiv({ cls: 'sw-bundle-mention' });
							appendBundleMention(mention, openUrl);
							mention.appendText(' ');
							appendExternalLink(mention, 'Product page', PRODUCT_URL, openUrl);
						}
						buildConsentBlock(infoEl, consent, () => this.openCheckout?.() ?? false, openUrl);
						appendBundleButton(infoEl, openUrl);
						this.legacyBuyEl = st.settingEl;
					},
				});
				buyRows.push({
					name: 'Checking region…',
					visible: () => this.regionChecking(),
					render: (st) => { this.legacyCheckingEl = st.settingEl; },
				});
				buyRows.push({
					name: 'Streakwise Pro',
					desc: 'Couldn\'t check your region. Reopen settings later to try again.',
					visible: () => this.regionFailed(),
					render: (st) => { this.legacyRegionNoteEl = st.settingEl; },
				});
			}
			if (!keyFirst) rows.push(...buyRows);
			if (this.plugin.deviceCode) {
				rows.push({
					name: 'This device',
					desc: `Device code ${this.plugin.deviceCode}. In the Polar customer portal this device is listed as "${this.plugin.deviceLabel}".`,
				});
			}
			rows.push({
				name: 'License key',
				desc: (this.plugin.keyStore.kind === 'keychain'
					? 'Kept in Obsidian Keychain, not in your vault. '
					: 'Your Obsidian version has no Keychain, so the key is kept in plain text in data.json. Update Obsidian to 1.11.4+ for Keychain. ')
					+ 'Sent only to Polar (api.polar.sh) on Activate/Remove, then at most once a day. Up to 5 devices.',
				render: (st) => {
					const infoEl = (st as unknown as { infoEl?: HTMLElement }).infoEl ?? st.settingEl;
					st.addText((t) => {
						t.inputEl.type = 'password';
						t.setPlaceholder('License key').setValue(this.keyDraft)
							.onChange((v) => { this.keyDraft = v.trim(); });
					})
						.addButton((b) => b.setButtonText('Activate').setCta().onClick(async () => {
							if (!this.keyDraft.trim()) { new Notice('Paste your license key first.'); return; }
							b.setDisabled(true);
							try {
								await lic.activate(this.keyDraft.trim(), '');
								if (lic.isPro()) new Notice('Streakwise Pro activated! All Pro features are now unlocked.');
								else new Notice(`Couldn't activate license key: ${lic.state.message || 'Please check the key and try again.'}`, 8000);
							} finally {
								b.setDisabled(false);
								this.refresh();
							}
						}))
						.addButton((b) => b.setButtonText('Remove').onClick(async () => {
							await lic.clear();
							new Notice('License key removed.');
							this.refresh();
						}));
					renderLicenseFeedback(infoEl, {
						isPro: lic.isPro(),
						status: lic.state.status,
						message: lic.state.message ?? '',
						graceDaysLeft: lic.graceDaysLeft(),
						hasKey: !!lic.state.key,
					});
				},
			});
			if (keyFirst) rows.push(...buyRows);
			return { heading: 'Pro license', rows };
		}
		// Free-only build: no key field, no purchase link, no network.
		return {
			heading: 'Pro',
			rows: [{
				name: 'Streakwise Pro — coming soon',
				desc: 'Free version: yearly heatmap and daily streak of one habit. Planned for Pro: flexible streaks, month, week, quarter and '
					+ 'year-to-date views, multiple habits, PNG export and CSV export.',
			}],
		};
	}
}
