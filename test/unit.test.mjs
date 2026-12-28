import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { writeFixtures, writeMdict, PNG } from "./fixture.mjs";
import { WORDS } from "./records.mjs";
// Used only here, as an independent compressor to test against. It is never shipped.
import minilzo from "../node_modules/js-mdict/dist/esm/lzo1x.js";
import { Dictionary, DictionaryManager } from "./.out/dictionary.cjs";
import { decompress } from "./.out/lzo.cjs";
import { candidates, segmentWords, wordAt } from "./.out/words.cjs";

const folder = mkdtempSync(path.join(os.tmpdir(), "mdict-"));
writeFixtures(folder);
const dictionary = new Dictionary("demo", path.join(folder, "demo.mdx"));
after(() => dictionary.close());
const html = (word) => dictionary.lookup(word).map((e) => e.html);

test("looks up ignoring case, preferring the exact spelling", () => {
	assert.match(html("APPLE")[0], /苹果/);
	assert.match(html("polish")[0], /擦亮/);
	assert.match(html("Polish")[0], /波兰/);
	assert.equal(html("Polish").length, 2);
});

test("reads the last entry, follows links, survives link loops", () => {
	assert.deepEqual(html("zebra"), ["<p>last entry</p>"]);
	assert.deepEqual(html("ran"), ["<p>v. 跑</p>"]);
	assert.deepEqual(html("loop-a"), []);
	assert.deepEqual(html("missing"), []);
});

test("finds resources in the MDD and beside the MDX, but not outside", () => {
	assert.deepEqual(dictionary.resource("img/dot.png"), PNG);
	writeFileSync(path.join(folder, "side.css"), "a{}");
	assert.equal(dictionary.resource("side.css").toString(), "a{}");
	writeFileSync(path.join(folder, "..", "mdict-outside.css"), "secret");
	assert.equal(dictionary.resource("../mdict-outside.css"), null);
	assert.equal(dictionary.resource("demo.mdx"), null);
});

test("manager reports a broken dictionary and keeps the others", () => {
	const configs = [
		{ name: "", mdxPath: path.join(folder, "nope.mdx"), mddPaths: "", enabled: true },
		{ name: "", mdxPath: path.join(folder, "demo.mdx"), mddPaths: "", enabled: true },
	];
	const manager = new DictionaryManager(() => configs, (p) => p);
	const error = console.error;
	console.error = () => {};
	assert.deepEqual(manager.active().map((d) => d.name), ["demo"]);
	console.error = error;
	assert.equal(manager.status(configs[0]).ok, false);
	assert.equal(manager.status(configs[1]).ok, true);
	manager.reset();
});

test("splits words in several languages", () => {
	assert.equal(wordAt("A well-known fact.", 8).word, "well-known");
	assert.equal(wordAt("Hello, world", 5).word, "Hello");
	assert.equal(wordAt("a , b", 2), null);
	assert.ok(segmentWords("我喜欢苹果").length > 1);
});

test("suggests base forms", () => {
	const has = (word, base) => assert.ok(candidates(word).includes(base), `${word} -> ${base}`);
	has("apples", "apple");
	has("stories", "story");
	has("running", "run");
	has("hoping", "hope");
	has("adding", "add");
	has("stopped", "stop");
	has("l'homme", "homme");
	has("Anna's", "anna");
	has("apple,", "apple");
});

const compress = (data) => Uint8Array.from(minilzo.compress({ inputBuffer: new Uint8Array(data) }));

test("decompresses LZO data of many shapes", () => {
	let seed = 1;
	const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
	for (let round = 0; round < 400; round++) {
		// Mixes fresh bytes with copies from near and far, to reach every instruction type.
		const data = [];
		const size = 1 + random(round % 20 === 0 ? 150000 : 3000);
		while (data.length < size) {
			if (data.length > 4 && random(3) > 0) {
				const from = data.length - 1 - random(Math.min(data.length - 1, [8, 2000, 16000, 48000][random(4)]));
				for (let i = 0, n = 2 + random(random(10) === 0 ? 600 : 12); i < n; i++) data.push(data[from + i]);
			} else {
				for (let n = 1 + random(random(10) === 0 ? 400 : 6); n > 0; n--) data.push(random(256));
			}
		}
		const original = Buffer.from(data);
		assert.ok(original.equals(decompress(compress(original), original.length)), `round ${round}`);
	}
});

test("rejects damaged LZO data", () => {
	const packedData = compress(Buffer.from("hello hello hello hello hello hello"));
	assert.throws(() => decompress(packedData.subarray(0, 6), 35), /Corrupt/);
	assert.throws(() => decompress(packedData, 10), /Corrupt/);
	assert.throws(() => decompress(packedData, 100), /Corrupt/);
});

test("reads a dictionary with LZO blocks", () => {
	const file = path.join(folder, "lzo.mdx");
	const block = (data) => Buffer.concat([Buffer.from([1, 0, 0, 0]), Buffer.alloc(4), compress(data)]);
	writeMdict(file, WORDS, { packed: block });
	const lzo = new Dictionary("lzo", file);
	assert.match(lzo.lookup("apple")[0].html, /苹果/);
	assert.deepEqual(lzo.lookup("zebra").map((e) => e.html), ["<p>last entry</p>"]);
	lzo.close();
});
