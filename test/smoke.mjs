// Loads the built main.js (with the real MDict reader inside) and opens real fixture files.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { writeFixtures } from "./fixture.mjs";

const folder = mkdtempSync(path.join(os.tmpdir(), "mdict-"));
writeFixtures(folder);

class Base {}
const load = Module._load;
Module._load = (request, ...rest) =>
	request === "obsidian"
		? { Plugin: Base, PluginSettingTab: Base, Setting: Base, TextComponent: Base, Notice: Base, FileSystemAdapter: Base, setIcon() {} }
		: load(request, ...rest);

const WordPeekPlugin = createRequire(import.meta.url)("../main.js").default;
const plugin = new WordPeekPlugin();
let ready;
const el = { setAttribute() {}, toggleClass() {} };
Object.assign(plugin, {
	app: { vault: { adapter: {} }, workspace: { on() {}, onLayoutReady: (f) => (ready = f) } },
	loadData: async () => ({ dictionaries: [{ name: "", mdxPath: path.join(folder, "demo.mdx"), mddPaths: "", enabled: true }] }),
	addSettingTab() {}, addRibbonIcon: () => el, addCommand() {}, registerEvent() {}, registerDomEvent() {},
});
globalThis.window = { document: {}, setTimeout, clearTimeout };
await plugin.onload();
assert.ok(ready);

const [dictionary] = plugin.dictionaries.active();
assert.equal(dictionary.name, "demo");
assert.match(dictionary.lookup("Apple")[0].html, /苹果/);
assert.match(dictionary.resource("demo.css").toString(), /\.hw/);
plugin.dictionaries.reset();
console.log("Built plugin smoke check passed");

// The GPL-licensed LZO module must not be in the released file.
assert.doesNotMatch(readFileSync(new URL("../main.js", import.meta.url), "utf8"), /minilzo|oberhumer|GNU General Public/i);
console.log("Bundle license check passed");
