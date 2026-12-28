import path from "node:path";
import { Editor, FileSystemAdapter, Notice, Plugin, setIcon } from "obsidian";
import { DictionaryManager } from "./dictionary";
import { selectedText, wordAtCaret } from "./dom";
import { LookupPopup } from "./popup";
import { DEFAULT_SETTINGS, WordPeekSettingTab, Settings } from "./settings";
import { attachTriggers } from "./triggers";

export default class WordPeekPlugin extends Plugin {
	declare settings: Settings;
	dictionaries!: DictionaryManager;
	private popup!: LookupPopup;
	private ribbon!: HTMLElement;
	private cleanups: (() => void)[] = [];

	async onload(): Promise<void> {
		this.settings = Object.assign(structuredClone(DEFAULT_SETTINGS), (await this.loadData()) as Partial<Settings> | null);
		this.dictionaries = new DictionaryManager(
			() => this.settings.dictionaries,
			(file) => {
				const adapter = this.app.vault.adapter;
				const base = adapter instanceof FileSystemAdapter ? adapter.getBasePath() : "";
				return path.resolve(base, file);
			},
		);
		this.popup = new LookupPopup({
			dictionaries: () => this.dictionaries.active(),
			size: () => ({ width: this.settings.popupWidth, height: this.settings.popupHeight }),
			notify: (message) => new Notice(message),
		});

		this.addSettingTab(new WordPeekSettingTab(this.app, this));
		this.ribbon = this.addRibbonIcon("book-open", "", () => this.setEnabled(!this.settings.enabled));
		this.updateRibbon();

		this.addCommand({
			id: "toggle",
			name: "Toggle lookup popups",
			callback: () => this.setEnabled(!this.settings.enabled),
		});
		this.addCommand({
			id: "lookup",
			name: "Look up selection or word at cursor",
			callback: () => this.lookupCurrent(),
		});
		this.registerEvent(
			this.app.workspace.on("editor-menu", (menu, _editor: Editor) => {
				const found = selectedText(activeDocument) ?? wordAtCaret(activeDocument);
				if (!found) return;
				const label = found.word.length > 30 ? `${found.word.slice(0, 30)}...` : found.word;
				menu.addItem((item) =>
					item.setTitle(`Look up "${label}"`).setIcon("book-open").onClick(() =>
						this.popup.show(activeDocument, found.rect, found.word, "command"),
					),
				);
			}),
		);

		const attach = (win: Window) => {
			this.cleanups.push(
				attachTriggers(win, this.popup, () => this.settings, (type, handler) =>
					this.registerDomEvent(win.document, type, handler, { capture: true }),
				),
			);
		};
		attach(window);
		this.registerEvent(this.app.workspace.on("window-open", (_leaf, win) => attach(win)));
		this.registerEvent(this.app.workspace.on("window-close", () => this.popup.hide()));
		this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.popup.hide()));

		// Load after startup so the first lookup is instant and Obsidian opens normally.
		this.app.workspace.onLayoutReady(() => {
			if (this.settings.enabled) window.setTimeout(() => this.dictionaries.active(), 1000);
		});
	}

	onunload(): void {
		this.cleanups.forEach((cleanup) => cleanup());
		this.popup.hide();
		this.dictionaries.reset();
	}

	private lookupCurrent(): void {
		const found = selectedText(activeDocument) ?? wordAtCaret(activeDocument);
		if (found) this.popup.show(activeDocument, found.rect, found.word, "command");
		else new Notice("Select a word, or put the cursor on one.");
	}

	async setEnabled(enabled: boolean): Promise<void> {
		this.settings.enabled = enabled;
		if (!enabled) this.popup.hide();
		this.updateRibbon();
		await this.saveSettings();
		new Notice(`Dictionary popups ${enabled ? "on" : "off"}`);
	}

	private updateRibbon(): void {
		const { enabled } = this.settings;
		setIcon(this.ribbon, enabled ? "book-open" : "book");
		this.ribbon.setAttribute("aria-label", `Dictionary popups: ${enabled ? "on" : "off"}`);
		this.ribbon.toggleClass("is-active", enabled);
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}
