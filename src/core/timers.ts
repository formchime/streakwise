/** The subset of window used for timers; injected so unit tests can use fakes. */
export interface TimerApi {
	setTimeout(fn: () => void, ms: number): number;
	clearTimeout(id: number): void;
}

/**
 * Tracks pending timeouts so they can be cancelled when a settings tab hides or the plugin unloads.
 * After dispose(), new timeouts are not scheduled and sleep() never resolves, so no work runs on an unloaded plugin.
 */
export class TimerSet {
	private readonly ids = new Set<number>();
	private disposed = false;

	constructor(private readonly api: () => TimerApi) {}

	/** Schedules fn; returns null (and does nothing) after dispose(). */
	set(fn: () => void, ms: number): number | null {
		if (this.disposed) return null;
		const id = this.api().setTimeout(() => {
			this.ids.delete(id);
			if (!this.disposed) fn();
		}, ms);
		this.ids.add(id);
		return id;
	}

	/** Resolves after ms; stays pending forever if cleared or disposed first. */
	sleep(ms: number): Promise<void> {
		return new Promise<void>((resolve) => { this.set(resolve, ms); });
	}

	/** Cancels every pending timeout; new ones can still be scheduled. */
	clearAll(): void {
		if (this.ids.size === 0) return;
		const api = this.api();
		for (const id of this.ids) api.clearTimeout(id);
		this.ids.clear();
	}

	/** Cancels every pending timeout and refuses new ones. */
	dispose(): void {
		this.disposed = true;
		this.clearAll();
	}

	get pending(): number {
		return this.ids.size;
	}
}
