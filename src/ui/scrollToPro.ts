/**
 * Scroll the settings pane to the Pro license section.
 * Used by the upgrade command (and the free heatmap hint). No network and no browser.
 */

const PRO_SECTION_NAMES = new Set(['Pro license', 'Pro']);
/** Open settings, then a few frames for Obsidian to draw the tab. */
const SCROLL_ATTEMPTS = 10;
const SCROLL_INTERVAL_MS = 50;

interface ScrollTarget {
	textContent?: string | null;
	scrollIntoView?: (opts?: ScrollIntoViewOptions) => void;
	querySelector?: (sel: string) => ScrollTarget | null;
	querySelectorAll?: (sel: string) => ArrayLike<ScrollTarget>;
	closest?: (sel: string) => ScrollTarget | null;
}

export interface ScrollTimers {
	setTimeout(fn: () => void, ms: number): number;
	clearTimeout(id: number): void;
	requestAnimationFrame?(fn: () => void): number;
	cancelAnimationFrame?(id: number): void;
}

/** Prefer a marked Pro heading; otherwise the "Pro license" / "Pro" setting heading. */
export function findProSection(root: unknown): ScrollTarget | null {
	if (!root || typeof root !== 'object') return null;
	const el = root as ScrollTarget;
	if (typeof el.querySelector !== 'function') return null;
	const marked = el.querySelector('.sw-pro-section');
	if (marked) return marked;
	if (typeof el.querySelectorAll !== 'function') return null;
	const names = el.querySelectorAll('.setting-item-name');
	for (let i = 0; i < names.length; i++) {
		const name = names[i];
		if (!name) continue;
		const text = (name.textContent ?? '').replace(/\s+/g, ' ').trim();
		if (!PRO_SECTION_NAMES.has(text)) continue;
		const item = typeof name.closest === 'function' ? name.closest('.setting-item') : null;
		return item ?? name;
	}
	return null;
}

export function scrollProSectionIntoView(root: unknown): boolean {
	const target = findProSection(root);
	if (!target || typeof target.scrollIntoView !== 'function') return false;
	target.scrollIntoView({ block: 'start', inline: 'nearest' });
	return true;
}

/**
 * Retries until the Pro section is in the tab, then stops.
 * cancel() drops pending timers (settings hidden or plugin unloaded).
 */
export function createProScroll(timers?: ScrollTimers) {
	let generation = 0;
	let timer: number | null = null;
	let frame: number | null = null;
	const host = (): ScrollTimers | undefined => timers ?? (typeof window !== 'undefined' ? window : undefined);

	const clear = () => {
		const h = host();
		if (timer !== null) {
			h?.clearTimeout(timer);
			timer = null;
		}
		if (frame !== null) {
			h?.cancelAnimationFrame?.(frame);
			frame = null;
		}
	};

	return {
		cancel() {
			generation++;
			clear();
		},
		schedule(getRoot: () => unknown) {
			this.cancel();
			const gen = generation;
			const tick = (n: number) => {
				if (gen !== generation) return;
				timer = null;
				if (scrollProSectionIntoView(getRoot()) || n + 1 >= SCROLL_ATTEMPTS) return;
				const h = host();
				if (!h) return;
				timer = h.setTimeout(() => tick(n + 1), SCROLL_INTERVAL_MS);
			};
			const h = host();
			if (h && typeof h.requestAnimationFrame === 'function') {
				frame = h.requestAnimationFrame(() => {
					frame = null;
					tick(0);
				});
			} else {
				tick(0);
			}
		},
	};
}
