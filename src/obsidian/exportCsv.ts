import { App, normalizePath } from 'obsidian';

async function uniquePath(app: App, folder: string, baseName: string, ext: string): Promise<string> {
	const dir = normalizePath(folder || '/');
	if (dir !== '/' && !app.vault.getAbstractFileByPath(dir)) await app.vault.createFolder(dir);
	let path = normalizePath(`${dir === '/' ? '' : dir + '/'}${baseName}.${ext}`);
	for (let i = 2; app.vault.getAbstractFileByPath(path); i++) {
		path = normalizePath(`${dir === '/' ? '' : dir + '/'}${baseName}-${i}.${ext}`);
	}
	return path;
}

/** Save a text export inside the vault. Returns the new file path. */
export async function saveTextToVault(app: App, folder: string, baseName: string, ext: string, text: string): Promise<string> {
	const path = await uniquePath(app, folder, baseName, ext);
	await app.vault.create(path, text);
	return path;
}
