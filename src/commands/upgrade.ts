/**
 * Command palette entry that opens this plugin's settings on the Pro license section.
 * It does not fetch and does not open a browser; Buy Pro stays on the settings tab.
 */

export interface UpgradeCommandHost {
	license: { isPro(): boolean; isConfigured(): boolean };
	addCommand(command: { id: string; name: string; checkCallback: (checking: boolean) => boolean }): void;
	openSettings(opts?: { scrollToPro?: boolean }): void;
}

/** Shown only when Pro is off and this build can sell it (not the free-only build). */
export function upgradeCommandVisible(isPro: boolean, checkoutReady: boolean): boolean {
	return !isPro && checkoutReady;
}

/**
 * Opens the plugin settings tab. `app.setting` is not on the public App type.
 * eslint-plugin-obsidianmd does not flag this cast; a direct cast is the smallest form that type-checks.
 */
export function openPluginSettings(app: unknown, tabId: string, scrollToPro: boolean, schedule: () => void): void {
	const setting = (app as { setting?: { open(): void; openTabById(id: string): void } }).setting;
	if (!setting) return;
	setting.open();
	setting.openTabById(tabId);
	if (scrollToPro) schedule();
}

export function registerUpgradeCommand(plugin: UpgradeCommandHost, checkoutReady = !FREE_BUILD && plugin.license.isConfigured()): void {
	plugin.addCommand({
		id: 'upgrade-or-enter-license',
		name: 'Upgrade to Pro or enter license key',
		checkCallback: (checking: boolean) => {
			if (!upgradeCommandVisible(plugin.license.isPro(), checkoutReady)) return false;
			if (!checking) plugin.openSettings({ scrollToPro: true });
			return true;
		},
	});
}
