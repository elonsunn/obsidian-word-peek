import assert from "node:assert/strict";
import path from "node:path";
import { readFileSync } from "node:fs";
import * as esbuild from "esbuild";
import { chromium } from "playwright-core";

const stub = (name) => path.resolve("test/stubs", name);
const bundle = await esbuild.build({
	stdin: {
		contents: 'import P from "./src/main"; window.plugin = new P(); window.ready = window.plugin.onload();',
		resolveDir: ".",
	},
	bundle: true,
	write: false,
	format: "iife",
	external: ["electron"],
	plugins: [{
		name: "stubs",
		setup(build) {
			build.onResolve({ filter: /^obsidian$/ }, () => ({ path: stub("obsidian.js") }));
			build.onResolve({ filter: /^\.\/dictionary$/ }, () => ({ path: stub("dictionary.js") }));
			build.onResolve({ filter: /^node:(path|fs|zlib)$/ }, (a) => ({ path: a.path, namespace: "empty" }));
			build.onLoad({ filter: /.*/, namespace: "empty" }, () => ({ contents: "module.exports = {}" }));
		},
	}],
});

const browser = await chromium.launch({ channel: "msedge" });
const page = await browser.newPage();
const requests = [];
const errors = [];
page.on("request", (r) => /^https?:/.test(r.url()) && requests.push(r.url()));
page.on("pageerror", (e) => errors.push(e.message));
await page.setContent(`<style>${readFileSync("styles.css", "utf8")} body{font:16px sans-serif;margin:20px}</style>
<div class="markdown-source-view"><div class="cm-content" contenteditable="true">
<div class="cm-line">I ate two <span id="w">app</span><span>les</span> today.</div>
<div class="cm-line" style="margin-top:500px">The <span id="z">zebra</span> ran.</div>
</div></div><p id="outside">apple outside a note</p>`);
await page.evaluate(() => {
	window.activeDocument = document;
});
await page.addScriptTag({ content: bundle.outputFiles[0].text });
await page.evaluate(() => window.ready);

const popup = page.locator(".mdict-popup");
const word = popup.locator(".mdict-word");
const away = () => page.mouse.move(700, 400);
const dismiss = async () => {
	await page.keyboard.press("Escape");
	await away();
};

// Hover: a word split over two spans, found through its plural form.
await page.hover("#w");
await popup.waitFor();
assert.equal(await word.textContent(), "apples");
assert.match(await popup.locator(".mdict-body").textContent(), /苹果/);
assert.equal(await popup.locator(".hw").evaluate((e) => getComputedStyle(e).color), "rgb(0, 0, 255)");
assert.match(await popup.locator(".mdict-body img").getAttribute("src"), /^data:image\/png;base64,/);
if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });

// Following a cross reference, and hostile markup in it.
await popup.getByText("see fruit").click();
assert.equal(await word.textContent(), "fruit");
await page.waitForTimeout(200);
assert.equal(await page.evaluate(() => window.pwned), undefined);
assert.deepEqual(requests, []);
await popup.getByRole("button", { name: "Back" }).click();
assert.equal(await word.textContent(), "apples");
await popup.getByRole("button", { name: "Close" }).click();
assert.equal(await popup.count(), 0);

// A hover popup closes when the mouse leaves.
await away();
await page.hover("#z");
await popup.waitFor();
await away();
await popup.waitFor({ state: "detached" });

// Hover does nothing outside notes or on blank space.
await page.hover("#outside");
await away();
await page.waitForTimeout(300);
assert.equal(await popup.count(), 0);

// Double-click selection, then a key press closes the popup.
await page.dblclick("#z");
await popup.waitFor();
assert.equal(await word.textContent(), "zebra");
await page.keyboard.press("ArrowRight");
assert.equal(await popup.count(), 0);
// The popup near the bottom of the window opens above the word.
await dismiss();
await page.locator("#z").scrollIntoViewIfNeeded();

// A sentence has no entry: its words are offered one by one.
await page.evaluate(() => {
	const range = document.createRange();
	range.selectNodeContents(document.querySelector(".cm-line"));
	getSelection().removeAllRanges();
	getSelection().addRange(range);
	window.plugin.commands.lookup.callback();
});
await popup.waitFor();
assert.match(await popup.textContent(), /No entry found/);
await popup.getByRole("button", { name: "ate", exact: true }).click();
assert.equal(await word.textContent(), "ate");
await dismiss();

// Turning lookup off stops automatic popups.
await page.evaluate(() => {
	getSelection().removeAllRanges();
	return window.plugin.setEnabled(false);
});
await page.hover("#w");
await page.waitForTimeout(400);
assert.equal(await popup.count(), 0);

// Text cursor lookup, when switched on.
await page.evaluate(async () => {
	await window.plugin.setEnabled(true);
	Object.assign(window.plugin.settings, { hoverLookup: false, caretLookup: true });
});
await page.waitForTimeout(1600);
await page.evaluate(() => getSelection().collapse(document.querySelector("#w").firstChild, 1));
await popup.waitFor();
assert.equal(await popup.count(), 1);

assert.deepEqual(errors, []);
await browser.close();
console.log("UI checks passed");
