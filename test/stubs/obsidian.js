// Just enough of the Obsidian API to run the plugin in a plain browser.
window.notices = [];
export class Notice { constructor(message) { window.notices.push(message); } }
export class Plugin {
	constructor() {
		this.commands = {};
		this.app = { vault: { adapter: {} }, workspace: { on() {}, onLayoutReady() {} } };
	}
	loadData() { return Promise.resolve({ hoverDelay: 100 }); }
	saveData() { return Promise.resolve(); }
	addSettingTab() {}
	addRibbonIcon() { const el = document.createElement("div"); el.toggleClass = () => {}; return el; }
	addCommand(command) { this.commands[command.id] = command; }
	registerEvent() {}
	registerDomEvent(target, type, handler, options) { target.addEventListener(type, handler, options); }
}
export class PluginSettingTab {}
export class Setting {}
export class TextComponent {}
export class FileSystemAdapter {}
export const setIcon = () => {};
