import { moreDays } from '../core/plural';
import { Keymap, MarkdownPostProcessorContext, MarkdownRenderChild, Menu, Notice, PaneType, setIcon } from 'obsidian';
import { todayKey } from './time';
import type StreakwisePlugin from '../main';
import { applyFreeLimits, parseBlockConfig } from '../core/blockConfig';
import { buildHeatmapModel, type Cell, type HabitHeatmap, type HeatmapModel } from '../core/heatmapModel';
import { DedupedEntries, duplicatesInRange } from '../core/dailyEntries';
import { DailySource, resolveDailySource } from './dataSource';
import { habitValues } from '../core/habitSources';
import { formatDailyNoteName } from '../core/noteDates';
import { fitToContent, renderExportSvg, renderGridSvg, renderLegendSwatches, renderMarkSwatch, renderWeekdayAxis } from './renderSvg';
import type { Palette } from '../core/blockConfig';
import { savePngToVault, svgToPng } from './exportPng';
import { discoverProperties, habitLabel, replaceHabitInSource, setRuleInSource } from '../core/discover';
import { StreakRule, computeFlex, isClassicRule, ruleLabel, ruleLines, unitCount } from '../core/rules';
import { renderSummary } from '../ui/summary';
import { CheckInAmountModal, FlexPreviewModal } from '../ui/modals';
import { renderProHint, shouldShowProHint } from '../ui/proHint';
import {
	appendProPageLinks,
	lockedCardCopy,
	milestoneCooldownUntil,
	milestoneReached,
	renderMilestoneHint,
	renderViewChips,
	renderViewPreview,
	shouldShowMilestone,
	shouldShowViewChips,
	showGenericHint,
	workflowPrompt,
	type LockedView,
} from '../ui/proOffer';
import { renderStreakSaveHint, shouldShowStreakSave, streakSaveOffer } from '../ui/streakSaveHint';
import { rewriteBlock } from './blockSource';
import { openOrOfferDailyNote } from './dailyNote';
import { planCheckIn } from '../core/checkIn';
import { renderCheckInBar } from '../ui/checkInBar';
import { writeHabitCheckInOrNotice } from './checkIn';
import { dayTooltip } from '../core/dayTooltip';
import { fillDayTooltip, hideDayTooltip } from '../ui/dayTooltip';
import { habitCsv, habitSummaryMarkdown } from '../core/csvExport';
import { saveTextToVault } from './exportCsv';

/**
 * One rendered ```streakwise block. The plugin re-renders all blocks (debounced) when notes change,
 * are created, deleted or renamed, or when settings / the license change.
 */
export class HeatmapBlock extends MarkdownRenderChild {
	private exportInput: { model: HeatmapModel; palette: Palette; title: string; view: string; today: string } | null = null;
	private csvInput: { habits: { habit: string; values: Map<string, number>; rule: StreakRule }[]; today: string; weekStart: 0 | 1 } | null = null;
	/** Month or week details opened from the view chips. Not written into the note. */
	private viewPreview: LockedView | null = null;
	/** Drops a render that finished after a newer one started. */
	private renderGeneration = 0;

	constructor(containerEl: HTMLElement, private readonly source: string, private readonly plugin: StreakwisePlugin, private readonly ctx: MarkdownPostProcessorContext | null = null) {
		super(containerEl);
	}

	onload() {
		this.plugin.blocks.add(this);
		this.render();
	}

	onunload() {
		this.plugin.blocks.delete(this);
	}

	render() {
		const generation = ++this.renderGeneration;
		const s = this.plugin.settings;
		// Task text and inline fields live in the note body. Wait for that read so the first paint is complete.
		// Tags come from the metadata cache and do not need a file read.
		if (s.sourceCheckboxes || s.sourceInlineFields) {
			const source = resolveDailySource(this.plugin.app, s);
			if (!this.plugin.dailyIndex.bodiesReady(source)) {
				void this.plugin.dailyIndex.hydrate(source).then(() => { this.paint(generation); }, () => { this.paint(generation); });
				return;
			}
		}
		this.paint(generation);
	}

	private paint(generation: number) {
		if (generation !== this.renderGeneration) return;
		try {
			this.renderUnsafe();
		} catch (e) {
			if (generation !== this.renderGeneration) return;
			// S-25: never leave a blank block; say why.
			this.containerEl.empty();
			this.containerEl.createDiv({ cls: 'sw-message sw-error', text: `Streakwise: could not render this block (${e instanceof Error ? e.message : String(e)})` });
		}
	}

	private renderUnsafe() {
		const { plugin } = this;
		const s = plugin.settings;
		const root = this.containerEl;
		root.empty();
		root.addClass('sw-block');
		this.exportInput = null;
		this.csvInput = null;

		const source = resolveDailySource(plugin.app, s);
		const index = plugin.dailyIndex.get(source);
		const parsed = parseBlockConfig(this.source);
		if (parsed.habits.length === 0) parsed.habits = s.defaultHabit ? [s.defaultHabit] : [];
		if (parsed.habits.length === 0) {
			this.renderMissing(index, null);
			return;
		}

		const isPro = plugin.license.isPro();
		const proSoon = FREE_BUILD || !plugin.license.isConfigured();
		const { config, locked, lockedRule } = applyFreeLimits(parsed, isPro);
		const today = todayKey();
		const weekStart = config.weekStart ?? s.weekStart;
		const data = habitValues(index, config.habits, {
			sourceCheckboxes: s.sourceCheckboxes,
			sourceInlineFields: s.sourceInlineFields,
			sourceTags: s.sourceTags,
			habitMappingText: s.habitMappingText ?? '',
		});
		const model = buildHeatmapModel({
			view: config.view,
			anchor: config.anchor ?? today,
			today,
			weekStart,
			habits: config.habits,
			data,
			max: config.max,
			rule: config.rule,
		});

		for (const err of parsed.errors) root.createDiv({ cls: 'sw-message sw-error', text: err });
		// A Pro view or several habits: explain them, then still draw the free year view of the first habit.
		if (locked.length) this.renderLockedView(locked, proSoon);

		// Empty state: one hint card per note, no empty grid. --text-error stays for real errors only.
		if (index.byDay.size === 0) {
			this.renderEmptyState(source.folder, source.format);
			return;
		}

		// A habit name that no daily note uses: say so and offer the properties that do exist (fix S-first-run).
		const missing = config.habits.filter((h) => (data.get(h)?.size ?? 0) === 0);
		if (missing.length === config.habits.length) {
			this.renderMissing(index, missing[0] ?? null);
			return;
		}
		for (const h of missing) this.renderMissing(index, h, true);

		const dups = duplicatesInRange(index.duplicates, model.range);
		if (dups.length) {
			const d = dups[0];
			const more = dups.length > 1 ? ` (and ${moreDays(dups.length - 1)})` : '';
			root.createDiv({
				cls: 'sw-message',
				text: `${d?.day}: more than one daily note${more}. Using "${d?.used}"; ignoring ${d?.ignored.join(', ')}.`,
			});
		}

		const palette = config.palette ?? s.palette;
		const visible = model.habits.filter((h) => !missing.includes(h.habit));
		const single = visible.length === 1;
		const plainSingleHabit = single && !locked.length && !lockedRule && !parsed.errors.length && isClassicRule(config.rule);
		const canExport = !proSoon && !parsed.errors.length;
		this.exportInput = canExport ? { model, palette, title: config.title, view: config.view, today } : null;
		this.csvInput = canExport ? {
			habits: visible.map((h) => ({ habit: h.habit, values: data.get(h.habit) ?? new Map<string, number>(), rule: config.rule })),
			today, weekStart,
		} : null;

		// Header: block title (or the habit, for a single-habit block) and the block menu.
		const head = root.createDiv({ cls: 'sw-head' });
		const titleText = config.title || (single && visible[0] ? habitLabel(visible[0].habit) : '');
		head.createDiv({ cls: 'sw-title', text: titleText });
		const menuBtn = head.createEl('button', { cls: 'clickable-icon sw-menu-btn', attr: { 'aria-label': 'Streakwise options' } });
		setIcon(menuBtn, 'more-horizontal');
		const first = visible[0];
		this.registerDomEvent(menuBtn, 'click', (evt) => {
			this.openMenu(evt, { isPro, proSoon, canExport, today, weekStart, source, index,
				habit: first?.habit ?? '', values: first ? (data.get(first.habit) ?? new Map<string, number>()) : new Map<string, number>(), rule: config.rule });
		});

		if (lockedRule && first) this.renderRulePreview(lockedRule, data.get(first.habit) ?? new Map<string, number>(), today, weekStart, first.flex.current, proSoon);

		// Layout (S-11): summary and legend are HTML so they wrap in narrow panes; only the grid scrolls.
		const tip = root.createDiv({ cls: 'sw-tip', attr: { role: 'tooltip' } });
		for (const habit of visible) {
			const values = data.get(habit.habit) ?? new Map<string, number>();
			renderSummary(root, model, habit, today, !single || !!config.title, values);
			renderCheckInBar(root, planCheckIn(values, today, config.rule, habitLabel(habit.habit)), () => {
				void this.checkInHabit(habit.habit, values, today, config.rule, source, index.byDay.get(today)?.path);
			});
			// Weekday labels stay put; only the cells (and month labels) scroll.
			const row = root.createDiv({ cls: 'sw-grid-row' });
			const axis = renderWeekdayAxis(model);
			if (axis) row.appendChild(axis);
			const scroll = row.createDiv({ cls: 'sw-scroll-wrap' }).createDiv({ cls: 'sw-scroll' });
			scroll.appendChild(renderGridSvg(model, habit, palette, today, values));
			this.bindDayCells(scroll, tip, habit, values, today, source, index, config.rule);
			this.scrollToToday(scroll, today);
		}
		const legend = root.createDiv({ cls: 'sw-legend', attr: { role: 'img', 'aria-label': 'Colour scale: lighter is less, stronger is more' } });
		legend.createSpan({ text: 'Less', attr: { 'aria-hidden': 'true' } });
		legend.appendChild(renderLegendSwatches(palette));
		legend.createSpan({ text: 'More', attr: { 'aria-hidden': 'true' } });
		if (!isClassicRule(config.rule)) {
			if (config.rule.days !== null) {
				const rest = legend.createSpan({ cls: 'sw-legend-mark' });
				rest.appendChild(renderMarkSwatch('rest', palette));
				rest.appendText('Rest day');
			}
			if (config.rule.freezesPerMonth > 0) {
				const frozen = legend.createSpan({ cls: 'sw-legend-mark' });
				frozen.appendChild(renderMarkSwatch('frozen', palette));
				frozen.appendText('Freeze used');
			}
		}
		// Pro lines exist only in the sellable build; FREE_BUILD drops them from main.js entirely.
		if (!FREE_BUILD) {
			const proCardShown = !!lockedRule || locked.length > 0 || this.viewPreview !== null;
			if (shouldShowViewChips({
				isPro, proSoon, hasErrors: parsed.errors.length > 0, lockedCard: locked.length > 0, singleHabit: single, view: config.view,
			})) {
				renderViewChips(root, this.viewPreview, (view) => {
					this.viewPreview = view;
					this.render();
				});
				if (this.viewPreview) {
					renderViewPreview(root, this.viewPreview, {
						open: () => plugin.openSettings({ scrollToPro: true }),
						openUrl: (url) => { window.open(url); },
					});
				}
			}
			// A free daily streak that 2 freezes a month would have kept, then a milestone, then the general line.
			const saveState = { isPro, proSoon, dismissed: s.streakSaveHintDismissed, plainSingleHabit };
			const saveOffer = !proCardShown && first && !isPro && !proSoon && !s.streakSaveHintDismissed && plainSingleHabit
				? streakSaveOffer(data.get(first.habit) ?? new Map<string, number>(), today, weekStart)
				: null;
			const reached = plainSingleHabit && first ? milestoneReached(first.flex.current) : null;
			const line = workflowPrompt({
				streakSave: shouldShowStreakSave(saveState, saveOffer),
				milestone: shouldShowMilestone({
					isPro, proSoon, dismissedMilestone: s.proMilestoneDismissed, cooldownUntil: s.proMilestoneCooldownUntil,
					plainSingleHabit, proCardShown, hasErrors: parsed.errors.length > 0,
				}, today, reached),
				hint: showGenericHint(shouldShowProHint({
					isPro, proSoon, dismissed: s.proHintDismissed, proCardShown, hasErrors: parsed.errors.length > 0,
				}), reached),
			});
			if (line === 'streak-save' && saveOffer) {
				renderStreakSaveHint(root, saveOffer, {
					open: () => plugin.openSettings({ scrollToPro: true }),
					openUrl: (url) => { window.open(url); },
					dismiss: () => { void this.dismissStreakSaveHint(); },
				}, (el, name) => setIcon(el, name));
			} else if (line === 'milestone' && reached !== null) {
				const milestone = reached;
				renderMilestoneHint(root, milestone, {
					open: () => plugin.openSettings({ scrollToPro: true }),
					openUrl: (url) => { window.open(url); },
					dismiss: () => { void this.dismissMilestone(milestone, today); },
				}, (el, name) => setIcon(el, name));
			} else if (line === 'hint') {
				renderProHint(root, {
					open: () => plugin.openSettings({ scrollToPro: true }),
					dismiss: () => { void this.dismissProHint(); },
				}, (el, name) => setIcon(el, name));
			}
		}
	}

	private async dismissMilestone(milestone: number, today: string) {
		const s = this.plugin.settings;
		s.proMilestoneDismissed = Math.max(s.proMilestoneDismissed, milestone);
		s.proMilestoneCooldownUntil = milestoneCooldownUntil(today);
		await this.plugin.saveSettings();
		this.plugin.refreshBlocks();
	}

	private async dismissStreakSaveHint() {
		this.plugin.settings.streakSaveHintDismissed = true;
		await this.plugin.saveSettings();
		this.plugin.refreshBlocks();
	}

	private async dismissProHint() {
		this.plugin.settings.proHintDismissed = true;
		await this.plugin.saveSettings();
		this.plugin.refreshBlocks();
	}

	private openMenu(evt: MouseEvent, o: {
		isPro: boolean; proSoon: boolean; canExport: boolean; today: string; weekStart: 0 | 1; source: DailySource; index: DedupedEntries;
		habit: string; values: Map<string, number>; rule: StreakRule;
	}) {
		const { plugin } = this;
		const menu = new Menu();
		menu.addItem((i) => i.setTitle('Open today\'s daily note').setIcon('calendar-check').onClick(() => {
			void openOrOfferDailyNote(plugin.app, o.today, o.index.byDay.get(o.today)?.path, o.source, false, o.today);
		}));
		if (o.habit) {
			menu.addItem((i) => i.setTitle('Check in today').setIcon('check').onClick(() => {
				void this.checkInHabit(o.habit, o.values, o.today, o.rule, o.source, o.index.byDay.get(o.today)?.path);
			}));
		}
		if (o.habit) {
			menu.addItem((i) => i.setTitle(o.isPro ? 'Flexible streak…' : 'Preview a flexible streak').setIcon('flame').onClick(() => {
				new FlexPreviewModal(plugin.app, {
					habit: o.habit, values: o.values, today: o.today, weekStart: o.weekStart, current: o.rule, proSoon: o.proSoon,
					onApply: o.isPro ? (rule) => { void this.applyRule(rule); } : null,
					onLearnMore: () => plugin.openSettings({ scrollToPro: true }),
				}).open();
			}));
		}
		// Free-only build: no export at all (esbuild drops this block).
		if (!FREE_BUILD && !o.proSoon) {
			menu.addSeparator();
			menu.addItem((i) => {
				i.setTitle(o.isPro ? 'Export as PNG' : 'Export as PNG (Pro)').setIcon('image-down');
				if (!o.canExport) i.setDisabled(true);
				i.onClick(() => {
					if (o.isPro) void this.exportPng();
					else plugin.openSettings({ scrollToPro: true });
				});
			});
			menu.addItem((i) => {
				i.setTitle(o.isPro ? 'Export habit data as CSV' : 'Export habit data as CSV (Pro)').setIcon('file-spreadsheet');
				if (!o.canExport) i.setDisabled(true);
				i.onClick(() => {
					if (o.isPro) void this.exportCsv();
					else plugin.openSettings({ scrollToPro: true });
				});
			});
		}
		menu.addSeparator();
		menu.addItem((i) => i.setTitle('Streakwise settings').setIcon('settings').onClick(() => plugin.openSettings()));
		// Anchor to the button, so keyboard activation (no pointer position) opens it in the right place too.
		const r = (evt.currentTarget as HTMLElement | null)?.getBoundingClientRect();
		if (r) menu.showAtPosition({ x: r.right, y: r.bottom, left: true });
		else menu.showAtMouseEvent(evt);
	}

	private async applyRule(rule: StreakRule) {
		if (!this.ctx) return;
		await rewriteBlock(this.plugin.app, this.ctx, this.containerEl, this.source, setRuleInSource(this.source, ruleLines(rule)));
	}

	/** Free block that asks for a flexible streak: draw the free heatmap and show what the rule would give, from real notes. */
	private renderRulePreview(rule: StreakRule, values: Map<string, number>, today: string, weekStart: 0 | 1, classicCurrent: number, proSoon: boolean) {
		const res = computeFlex(values, rule, today, weekStart);
		const card = this.containerEl.createDiv({ cls: 'sw-pro-card' });
		const head = card.createDiv({ cls: 'sw-pro-card-head' });
		setIcon(head.createSpan({ cls: 'sw-pro-icon', attr: { 'aria-hidden': 'true' } }), 'flame');
		head.createSpan({ cls: 'sw-pro-card-title', text: `Flexible streak · ${ruleLabel(rule)}` });
		head.createSpan({ cls: 'sw-pro-badge', text: 'Pro' });
		const body = card.createDiv({ cls: 'sw-pro-card-body' });
		body.appendText('With this rule, your streak would be ');
		body.createEl('strong', { text: unitCount(res.current, res.unit) });
		body.appendText(` (best ${unitCount(res.longest, res.unit)}). Counting every day, it is ${unitCount(classicCurrent, 'day')}.`);
		const actions = card.createDiv({ cls: 'sw-pro-card-actions' });
		const btn = actions.createEl('button', { cls: 'mod-cta', text: proSoon ? 'Open settings' : 'See Streakwise Pro' });
		this.registerDomEvent(btn, 'click', () => this.plugin.openSettings({ scrollToPro: true }));
		actions.createSpan({ cls: 'sw-pro-card-note', text: proSoon ? 'Flexible streaks are coming to Pro.' : 'Calculated from your own notes. Nothing is sent anywhere.' });
		if (!FREE_BUILD && !proSoon) appendProPageLinks(card, (url) => { window.open(url); });
	}

	/** A view or several habits were requested in the free version: say what Pro adds. The free year view still draws. */
	private renderLockedView(locked: string[], proSoon: boolean) {
		const card = this.containerEl.createDiv({ cls: 'sw-pro-card' });
		const head = card.createDiv({ cls: 'sw-pro-card-head' });
		setIcon(head.createSpan({ cls: 'sw-pro-icon', attr: { 'aria-hidden': 'true' } }), 'lock');
		const copy = lockedCardCopy(locked, proSoon);
		head.createSpan({ cls: 'sw-pro-card-title', text: copy.title });
		card.createDiv({ cls: 'sw-pro-card-body', text: copy.body });
		const actions = card.createDiv({ cls: 'sw-pro-card-actions' });
		const btn = actions.createEl('button', { cls: 'mod-cta', text: proSoon ? 'Open settings' : 'See Streakwise Pro' });
		this.registerDomEvent(btn, 'click', () => this.plugin.openSettings({ scrollToPro: true }));
		if (!FREE_BUILD && !proSoon) appendProPageLinks(card, (url) => { window.open(url); });
	}

	/**
	 * No usable habit: none set, or no daily note has it. Lists the properties the daily notes do have;
	 * selecting one rewrites only the habits line of this block. `inline` = one line above the grid (multi-habit block).
	 */
	private renderMissing(index: DedupedEntries, habit: string | null, inline = false) {
		const found = discoverProperties(index, 6).filter((p) => p.name.toLowerCase() !== habit?.toLowerCase());
		const card = this.containerEl.createDiv({ cls: inline ? 'sw-message sw-missing-inline' : 'sw-empty-card' });
		if (!inline) card.createDiv({ cls: 'sw-empty-title', text: habit ? `No daily note has “${habit}” yet` : 'Pick a habit to track' });
		const desc = card.createDiv({ cls: inline ? '' : 'sw-empty-desc' });
		if (inline && habit) desc.appendText(`No daily note has “${habit}” yet. `);
		if (found.length) {
			desc.appendText(inline ? 'Found: ' : 'Your daily notes have these properties. Select one to use it here:');
			const chips = card.createDiv({ cls: 'sw-chips' });
			for (const p of found) {
				const chip = chips.createEl('button', { cls: 'sw-chip' });
				chip.createSpan({ text: p.name });
				chip.createSpan({ cls: 'sw-chip-count', text: String(p.notes) });
				chip.setAttr('aria-label', `Use ${p.name} (in ${p.notes} daily notes)`);
				this.registerDomEvent(chip, 'click', () => {
					if (!this.ctx) return;
					void rewriteBlock(this.plugin.app, this.ctx, this.containerEl, this.source, replaceHabitInSource(this.source, habit ?? '', p.name));
				});
			}
		} else if (!inline) {
			desc.appendText('Add a property to your daily notes, for example ');
			desc.createEl('code', { text: 'exercise: true' });
			desc.appendText(' or ');
			desc.createEl('code', { text: 'reading: 30' });
			desc.appendText(', then this heatmap fills in by itself.');
		}
	}

	/** Hint card shown once per note; later blocks in the same note get a one-line pointer. */
	private renderEmptyState(folder: string, format: string) {
		const root = this.containerEl;
		const view = root.closest('.markdown-preview-view, .markdown-source-view, .markdown-rendered');
		const first = view?.querySelector('.sw-empty-card');
		if (first && !root.contains(first)) {
			root.createDiv({ cls: 'sw-message', text: 'No daily notes found yet (see the first heatmap in this note).' });
			return;
		}
		const card = root.createDiv({ cls: 'sw-empty-card' });
		card.createDiv({ cls: 'sw-empty-title', text: 'No daily notes found yet' });
		const desc = card.createDiv({ cls: 'sw-empty-desc' });
		desc.appendText('Streakwise looks in ');
		if (folder) {
			desc.appendText('the folder ');
			desc.createEl('code', { text: folder });
		} else desc.appendText('your vault root');
		desc.appendText(' and its subfolders for notes named like ');
		desc.createEl('code', { text: formatDailyNoteName(todayKey(), format) });
		desc.appendText(` (format ${format})`);
		desc.appendText('. Create a daily note, or change the location in settings.');
		const btn = card.createEl('button', { text: 'Open Streakwise settings' });
		btn.onclick = () => { this.plugin.openSettings(); };
	}

	/**
	 * Narrow panes: right-align today's column and show fades on edges that can scroll.
	 * Re-aligns when the pane is resized, unless the user has scrolled the grid themselves.
	 */
	private scrollToToday(scroll: HTMLElement, today: string) {
		let userScrolled = false;
		let ours = false;
		const update = () => {
			const max = scroll.scrollWidth - scroll.clientWidth;
			const wrap = scroll.parentElement;
			wrap?.toggleClass('sw-fade-left', scroll.scrollLeft > 1);
			wrap?.toggleClass('sw-fade-right', scroll.scrollLeft < max - 1);
		};
		const align = () => {
			const cell = scroll.querySelector(`rect[data-day="${today}"]`);
			if (cell && scroll.scrollWidth > scroll.clientWidth) {
				const c = cell.getBoundingClientRect(), b = scroll.getBoundingClientRect();
				ours = true;
				scroll.scrollLeft += c.right - b.right + 40; // keep today clear of the 24px edge fade
			}
			update();
		};
		scroll.addEventListener('scroll', () => {
			if (ours) ours = false; else userScrolled = true;
			update();
		}, { passive: true });
		let lastWidth = 0;
		const ro = new ResizeObserver(() => {
			if (scroll.clientWidth === lastWidth) return;
			lastWidth = scroll.clientWidth;
			if (userScrolled) update(); else align();
		});
		ro.observe(scroll);
		this.register(() => ro.disconnect());
		window.requestAnimationFrame(align);
	}

	private bindDayCells(
		scroll: HTMLElement,
		tip: HTMLElement,
		habit: HabitHeatmap,
		values: Map<string, number>,
		today: string,
		source: DailySource,
		index: DedupedEntries,
		rule: StreakRule,
	) {
		const { plugin } = this;
		const cellOf = (day: string): Cell | null => {
			for (const week of habit.weeks) for (const c of week) if (c?.day === day) return c;
			return null;
		};
		const show = (rect: Element) => {
			const day = rect.getAttribute('data-day');
			const cell = day ? cellOf(day) : null;
			if (!cell) return;
			fillDayTooltip(tip, dayTooltip(cell, habit.habit, values, today, rule));
			const box = rect.getBoundingClientRect();
			const host = this.containerEl.getBoundingClientRect();
			tip.setCssProps({
				left: `${Math.max(0, box.left - host.left)}px`,
				top: `${Math.max(0, box.bottom - host.top + 6)}px`,
			});
		};
		const hide = () => hideDayTooltip(tip);
		const openDay = (day: string, newTab: PaneType | boolean) => {
			void openOrOfferDailyNote(plugin.app, day, index.byDay.get(day)?.path, source, newTab, today);
		};
		this.registerDomEvent(scroll, 'click', (evt) => {
			const cell = (evt.target as Element | null)?.closest?.('rect[data-day]');
			const day = cell?.getAttribute('data-day');
			if (day) openDay(day, Keymap.isModEvent(evt));
		});
		this.registerDomEvent(scroll, 'pointerover', (evt) => {
			const cell = (evt.target as Element | null)?.closest?.('rect[data-day]');
			if (cell) show(cell);
		});
		this.registerDomEvent(scroll, 'pointerleave', hide);
		this.registerDomEvent(scroll, 'focusin', (evt) => {
			const cell = (evt.target as Element | null)?.closest?.('rect[data-day]');
			if (cell) show(cell);
		});
		this.registerDomEvent(scroll, 'focusout', hide);
		this.registerDomEvent(scroll, 'keydown', (evt) => {
			const key = evt.key;
			if (key !== 'Enter' && key !== ' ') return;
			const cell = (evt.target as Element | null)?.closest?.('rect[data-day]');
			const day = cell?.getAttribute('data-day');
			if (!day) return;
			evt.preventDefault();
			openDay(day, false);
		});
		scroll.addEventListener('scroll', hide, { passive: true });
	}

	private async checkInHabit(
		habit: string,
		values: Map<string, number>,
		today: string,
		rule: StreakRule,
		source: DailySource,
		existingPath: string | undefined,
	) {
		const plan = planCheckIn(values, today, rule, habitLabel(habit));
		const write = async (value: boolean | number) => {
			const ok = await writeHabitCheckInOrNotice(this.plugin.app, {
				habit, day: today, existingPath, source, value,
			});
			if (ok) new Notice(value === false ? `Cleared ${habitLabel(habit)} for today` : `Checked in ${habitLabel(habit)}`);
		};
		if (plan.done) { await write(false); return; }
		if (plan.numeric) {
			new CheckInAmountModal(this.plugin.app, habit, plan.suggestedAmount, (amount) => { void write(amount); }).open();
			return;
		}
		await write(true);
	}

	async exportCsv(): Promise<string | null> {
		if (FREE_BUILD || !this.csvInput || !this.plugin.license.isPro()) return null;
		const { habits, today, weekStart } = this.csvInput;
		try {
			const folder = this.plugin.settings.exportFolder;
			const csvPath = await saveTextToVault(this.plugin.app, folder, `streakwise-habits-${today}`, 'csv', habitCsv(habits));
			const summaryPath = await saveTextToVault(this.plugin.app, folder, `streakwise-summary-${today}`, 'md', habitSummaryMarkdown(habits, today, weekStart));
			new Notice(`Saved ${csvPath} and ${summaryPath}`);
			return csvPath;
		} catch (e) {
			new Notice(`Streakwise export failed: ${(e as Error).message}`);
			return null;
		}
	}

	async exportPng(): Promise<string | null> {
		if (!this.exportInput || !this.plugin.license.isPro()) return null;
		const { model, palette, title, view, today } = this.exportInput;
		// Attach off-screen inside the block so theme CSS applies, then measure real text widths.
		const svg = renderExportSvg(model, palette, title, today);
		const holder = this.containerEl.createDiv({ cls: 'sw-export-holder' });
		holder.appendChild(svg);
		try {
			fitToContent(svg);
			const bg = getComputedStyle(this.containerEl).getPropertyValue('--background-primary').trim() || '#ffffff';
			const png = await svgToPng(svg, bg);
			const path = await savePngToVault(this.plugin.app, this.plugin.settings.exportFolder, `streakwise-${view}-${today}`, png);
			new Notice(`Saved ${path}`);
			return path;
		} catch (e) {
			new Notice(`Streakwise export failed: ${(e as Error).message}`);
			return null;
		} finally {
			holder.remove();
		}
	}
}
