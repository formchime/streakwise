import { DayTooltip, dayTooltipText } from '../core/dayTooltip';

interface TipHost {
	createDiv(o?: { cls?: string; text?: string; attr?: Record<string, string> }): TipHost;
	createSpan(o?: { cls?: string; text?: string; attr?: Record<string, string> }): TipHost;
	empty(): void;
	addClass(c: string): void;
	removeClass(c: string): void;
	setCssProps?(props: Record<string, string>): void;
	style?: { left: string; top: string };
}

/** Draw the hover/focus card. Position is set by the caller from the cell's box. */
export function fillDayTooltip(tipEl: TipHost, tip: DayTooltip) {
	tipEl.empty();
	tipEl.createDiv({ cls: 'sw-tip-date', text: tip.dateLabel });
	tipEl.createDiv({ cls: 'sw-tip-status', text: `${tip.habit}: ${tip.status}` });
	if (tip.streak) tipEl.createDiv({ cls: 'sw-tip-streak', text: tip.streak });
	if (tip.action) tipEl.createDiv({ cls: 'sw-tip-action', text: tip.action });
	tipEl.addClass('sw-tip-visible');
}

export function hideDayTooltip(tipEl: TipHost) {
	tipEl.removeClass('sw-tip-visible');
	tipEl.empty();
}

export function tooltipAria(tip: DayTooltip): string {
	return dayTooltipText(tip).replace(/\n/g, '. ');
}
