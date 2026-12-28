// In-memory stand-in: the browser has no file system. Uses the same records as the real fixtures.
import { WORDS } from "../records.mjs";
const entries = new Map(WORDS.map(([k, v]) => [k.toLowerCase(), v]));
const demo = {
	name: "demo",
	lookup: (word) => {
		const html = entries.get(word.toLowerCase());
		return html ? [{ headword: word, html }] : [];
	},
	resource: (name) => {
		if (name === "demo.css") return { toString: () => ".hw { color: rgb(0, 0, 255) }" };
		if (name === "img/dot.png") return { toString: () => "iVBORw0KGgo=" };
		return null;
	},
};
export class DictionaryManager {
	active() { return [demo]; }
	reset() {}
}
