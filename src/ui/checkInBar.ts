import { CheckInPlan } from '../core/checkIn';

interface BarParent {
	createDiv(o?: { cls?: string; text?: string; attr?: Record<string, string> }): BarParent;
	createEl(tag: 'button', o?: { cls?: string; text?: string; attr?: Record<string, string> }): BarParent;
	addEventListener(type: 'click', l: (e: { preventDefault(): void; stopPropagation(): void }) => void): void;
}

/** One check-in control under the streak summary. */
export function renderCheckInBar<T extends BarParent>(
	parent: T,
	plan: CheckInPlan,
	onClick: () => void,
): T {
	const row = parent.createDiv({ cls: 'sw-checkin' }) as T;
	const btn = row.createEl('button', {
		cls: plan.done ? 'sw-checkin-btn sw-checkin-done' : 'mod-cta sw-checkin-btn',
		text: plan.buttonLabel,
		attr: { type: 'button', 'aria-label': plan.ariaLabel },
	}) as T;
	btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); onClick(); });
	return row;
}
