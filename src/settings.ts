import { App, Notice, PluginSettingTab, Setting, TextComponent } from "obsidian";
import type { DictionaryConfig } from "./dictionary";
import type WordPeekPlugin from "./main";

export interface Settings {
	enabled: boolean;
	dictionaries: DictionaryConfig[];
	selectionLookup: boolean;
	hoverLookup: boolean;
	hoverModifier: "none" | "ctrl" | "alt" | "shift";
	hoverDelay: number;
	caretLookup: boolean;
	popupWidth: number;
	popupHeight: number;
}

export const DEFAULT_SETTINGS: Settings = {
	enabled: true,
	dictionaries: [],
	selectionLookup: true,
	hoverLookup: true,
	hoverModifier: "none",
	hoverDelay: 500,
	caretLookup: false,
	popupWidth: 420,
	popupHeight: 360,
};

/** The parts of Electron used here. Obsidian provides them on desktop. */
interface Electron {
	remote?: {
		dialog: {
			showOpenDialog(options: object): Promise<{ canceled: boolean; filePaths: string[] }>;
		};
	};
	webUtils?: { getPathForFile(file: File): string };
}

/** Opens the system file picker and returns the chosen full paths. */
async function pickFiles(extension: "mdx" | "mdd", multiple: boolean, done: (paths: string[]) => unknown): Promise<void> {
	const fail = (reason: unknown) => {
		console.error("Word Peek: file picker failed", reason);
		new Notice(`Word Peek: could not get the file (${String(reason)}). Use "Add by path" instead.`, 10000);
	};
	try {
		const electron = require("electron") as Electron;
		// The native dialog returns full paths directly.
		if (electron.remote?.dialog) {
			const result = await electron.remote.dialog.showOpenDialog({
				properties: multiple ? ["openFile", "multiSelections"] : ["openFile"],
				filters: [{ name: extension.toUpperCase(), extensions: [extension] }],
			});
			if (!result.canceled) await done(result.filePaths);
			return;
		}
		const input = activeDocument.body.createEl("input");
		input.type = "file";
		input.accept = `.${extension}`;
		input.multiple = multiple;
		input.hidden = true;
		input.addEventListener("cancel", () => input.remove());
		const chosen = async () => {
			try {
				const paths = Array.from(input.files ?? [])
					.map((file) => electron.webUtils?.getPathForFile(file) ?? (file as { path?: string }).path ?? "")
					.filter(Boolean);
				if (paths.length > 0) await done(paths);
				else fail("no file path available");
			} catch (error) {
				fail(error);
			} finally {
				input.remove();
			}
		};
		input.addEventListener("change", () => void chosen());
		input.click();
	} catch (error) {
		fail(error);
	}
}

export class WordPeekSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: WordPeekPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl, plugin } = this;
		const settings = plugin.settings;
		const save = () => plugin.saveSettings();
		containerEl.empty();

		new Setting(containerEl)
			.setName("Enable lookup")
			.setDesc("Turns automatic popups on or off. The lookup command always works.")
			.addToggle((t) => t.setValue(settings.enabled).onChange((v) => plugin.setEnabled(v)));
		new Setting(containerEl)
			.setName("Look up selected text")
			.addToggle((t) => t.setValue(settings.selectionLookup).onChange((v) => ((settings.selectionLookup = v), save())));
		new Setting(containerEl)
			.setName("Look up on mouse hover")
			.addToggle((t) => t.setValue(settings.hoverLookup).onChange((v) => ((settings.hoverLookup = v), save())));
		new Setting(containerEl)
			.setName("Hover key")
			.setDesc("Require a held key for hover lookup.")
			.addDropdown((d) =>
				d
					.addOptions({ none: "None", ctrl: "Ctrl / Cmd", alt: "Alt", shift: "Shift" })
					.setValue(settings.hoverModifier)
					.onChange((v) => ((settings.hoverModifier = v as Settings["hoverModifier"]), save())),
			);
		new Setting(containerEl)
			.setName("Delay before popup (ms)")
			.addSlider((s) =>
				s.setLimits(100, 1500, 50).setValue(settings.hoverDelay)
					.onChange((v) => ((settings.hoverDelay = v), save())),
			);
		new Setting(containerEl)
			.setName("Look up the word at the text cursor")
			.setDesc("Shows the popup when the editing cursor rests on a word.")
			.addToggle((t) => t.setValue(settings.caretLookup).onChange((v) => ((settings.caretLookup = v), save())));
		new Setting(containerEl)
			.setName("Popup width")
			.addSlider((s) =>
				s.setLimits(280, 800, 20).setValue(settings.popupWidth)
					.onChange((v) => ((settings.popupWidth = v), save())),
			);
		new Setting(containerEl)
			.setName("Popup height")
			.addSlider((s) =>
				s.setLimits(200, 800, 20).setValue(settings.popupHeight)
					.onChange((v) => ((settings.popupHeight = v), save())),
			);

		new Setting(containerEl)
			.setName("Dictionaries")
			.setDesc("Results are shown in this order. Paths can be absolute or relative to the vault.")
			.setHeading()
			.addButton((b) =>
				b.setButtonText("Add MDX files").setCta().onClick(() =>
					pickFiles("mdx", true, async (paths) => {
						for (const mdxPath of paths) {
							settings.dictionaries.push({ name: "", mdxPath, mddPaths: "", enabled: true });
						}
						await save();
						this.reload();
					}),
				),
			)
			.addButton((b) =>
				b.setButtonText("Add by path").onClick(async () => {
					settings.dictionaries.push({ name: "", mdxPath: "", mddPaths: "", enabled: true });
					await save();
					this.display();
				}),
			)
			.addButton((b) => b.setButtonText("Reload").onClick(() => this.reload()));

		settings.dictionaries.forEach((config, index) => {
			const status = plugin.dictionaries.status(config);
			const header = new Setting(containerEl)
				.setName(`Dictionary ${index + 1}`)
				.setDesc(status?.message ?? "Not loaded yet. Press Reload to check it.")
				.addToggle((t) => t.setValue(config.enabled).onChange((v) => ((config.enabled = v), save())))
				.addExtraButton((b) =>
					b.setIcon("arrow-up").setTooltip("Move up").setDisabled(index === 0).onClick(async () => {
						const list = settings.dictionaries;
						[list[index - 1], list[index]] = [list[index], list[index - 1]];
						await save();
						this.display();
					}),
				)
				.addExtraButton((b) =>
					b.setIcon("trash").setTooltip("Remove").onClick(async () => {
						settings.dictionaries.splice(index, 1);
						await save();
						this.reload();
					}),
				);
			if (status && !status.ok) header.descEl.addClass("mod-warning");

			const path = (name: string, desc: string, key: "name" | "mdxPath" | "mddPaths", browse?: boolean) => {
				const setting = new Setting(containerEl).setName(name).setDesc(desc);
				let field: TextComponent;
				setting.addText((t) => {
					field = t;
					t.setValue(config[key]).onChange((v) => ((config[key] = v.trim().replace(/^"|"$/g, "")), save()));
				});
				if (browse) {
					setting.addExtraButton((b) =>
						b.setIcon("folder-open").setTooltip("Browse").onClick(() =>
							pickFiles(key === "mdxPath" ? "mdx" : "mdd", key === "mddPaths", async (paths) => {
								config[key] = paths.join(";");
								field.setValue(config[key]);
								await save();
							}),
						),
					);
				}
			};
			path("Display name", "Optional.", "name");
			path("MDX file", "The dictionary itself.", "mdxPath", true);
			path("MDD files", "Optional. Images, sounds and styles. Files named like the MDX are found automatically.", "mddPaths", true);
		});
	}

	private reload(): void {
		this.plugin.dictionaries.reset();
		this.plugin.dictionaries.active();
		this.display();
	}
}
