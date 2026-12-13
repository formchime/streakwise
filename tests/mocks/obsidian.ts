// Minimal `obsidian` stand-in for unit tests that import UI modules (aliased in `npm test`).
// Only what settings.ts touches is implemented.
import { FakeNode } from './fakeDom';
export class FakeEl extends FakeNode {}
type Chain = Record<string, (...a: unknown[]) => unknown>;
function chain(): Chain {
	const c: Chain = new Proxy({}, { get: (_t, k) => (k === 'inputEl' ? {} : () => c) }) as Chain;
	return c;
}
export class Setting {
	static created: Setting[] = [];
	settingEl = new FakeEl();
	controlEl = new FakeEl();
	infoEl = new FakeEl();
	/** Set by setDesc, matching Obsidian (the element is created lazily). */
	descEl: FakeEl | null = null;
	name = '';
	desc = '';
	buttons: Array<{ text: string; click?: () => unknown }> = [];
	constructor(_el?: unknown) { Setting.created.push(this); }
	setName(n: string) { this.name = n; return this; }
	setDesc(desc?: unknown) {
		if (!this.descEl) this.descEl = new FakeEl();
		if (typeof desc === 'string') {
			this.desc = desc;
			this.descEl.empty();
			this.descEl.text = desc;
		}
		return this;
	}
	setHeading() { return this; }
	addText(cb: (t: Chain) => void) { cb(chain()); return this; }
	addTextArea(cb: (t: Chain) => void) { cb(chain()); return this; }
	addDropdown(cb: (d: Chain) => void) { cb(chain()); return this; }
	addButton(cb: (b: Chain) => void) {
		const rec: { text: string; click?: () => unknown } = { text: '' };
		const b: Chain = new Proxy({}, { get: (_t, k) => (...a: unknown[]) => {
			if (k === 'setButtonText') rec.text = String(a[0]);
			if (k === 'onClick') rec.click = a[0] as () => unknown;
			return b;
		} }) as Chain;
		cb(b);
		this.buttons.push(rec);
		return this;
	}
}
/** Toggle per test: true simulates Obsidian 1.13+ (declarative API present on the base class). */
export const mockEnv = { declarative: true, updates: 0, domRefreshes: 0 };
export class PluginSettingTab {
	containerEl = new FakeEl();
	constructor(public app: unknown, public plugin: unknown) {}
	hide() {}
}
const proto = PluginSettingTab.prototype as unknown as Record<string, unknown>;
export function setDeclarative(on: boolean) {
	mockEnv.declarative = on;
	if (on) {
		proto.getSettingDefinitions = function () { return []; };
		proto.update = function () { mockEnv.updates++; };
		proto.refreshDomState = function () { mockEnv.domRefreshes++; };
	} else {
		delete proto.getSettingDefinitions;
		delete proto.update;
		delete proto.refreshDomState;
	}
}
setDeclarative(true);
export class MarkdownRenderChild {
	constructor(public containerEl: FakeEl) {}
	registerDomEvent(el: { addEventListener(type: string, listener: (e: unknown) => void): void }, type: string, listener: (e: unknown) => void) {
		el.addEventListener(type, listener);
	}
	register(_cb: () => void) {}
}

export class MenuItem {
	title = '';
	private click?: () => void;
	setTitle(t: string) { this.title = t; return this; }
	setIcon(_icon: string) { return this; }
	setDisabled(_d: boolean) { return this; }
	onClick(fn: () => void) { this.click = fn; return this; }
	activate() { this.click?.(); }
}

export class Menu {
	static opened: Menu[] = [];
	items: MenuItem[] = [];
	addItem(cb: (item: MenuItem) => void) {
		const item = new MenuItem();
		cb(item);
		this.items.push(item);
		return this;
	}
	addSeparator() { return this; }
	showAtPosition(_pos: unknown) { Menu.opened.push(this); }
	showAtMouseEvent(_evt: unknown) { Menu.opened.push(this); }
}

export class Modal {
	contentEl = new FakeEl();
	titleEl = { setText(_t: string) {} };
	constructor(public app: unknown) {}
	open() { (this as { onOpen?: () => void }).onOpen?.(); }
	close() { (this as { onClose?: () => void }).onClose?.(); }
}

export class SuggestModal<T = unknown> extends Modal {
	constructor(app: unknown) { super(app); void (null as unknown as T); }
}

export class Notice {
	constructor(public message = '') {}
}

export const Keymap = { isModEvent: () => false };
export const setIcon = () => {};
export const normalizePath = (p: string) => p;

export const moment = () => ({ isValid: () => true, format: () => '2026-10-21' });
export const requestUrl = async () => ({ status: 200, json: null });
export class App {}
export class TFile {}
export class TFolder {}
export const Platform = { isMacOS: false, isWin: false, isLinux: true, isIosApp: false, isAndroidApp: false };
