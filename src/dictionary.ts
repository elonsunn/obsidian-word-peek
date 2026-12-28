import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { MDD, MDX } from "js-mdict";

export interface DictionaryConfig {
	name: string;
	mdxPath: string;
	/** Semicolon separated. Empty means: use the .mdd files next to the .mdx. */
	mddPaths: string;
	enabled: boolean;
}

export interface Entry {
	headword: string;
	html: string;
}

type KeyItem = MDX["keywordList"][number];

const ASSET_EXTENSIONS = /\.(css|png|jpe?g|gif|svg|webp|bmp|mp3|wav|ogg|oga|m4a|aac|flac|spx|ttf|otf|woff2?)$/i;
const MAX_REDIRECTS = 5;

export function normalizeKey(word: string): string {
	return word.normalize("NFC").replace(/[\u2018\u2019]/g, "'").trim().toLowerCase();
}

function normalizeResourceKey(key: string): string {
	return "\\" + key.replace(/\//g, "\\").replace(/^\\+/, "").toLowerCase();
}

function buildIndex(items: KeyItem[], normalize: (key: string) => string): Map<string, KeyItem[]> {
	const index = new Map<string, KeyItem[]>();
	for (const item of items) {
		const key = normalize(item.keyText);
		const bucket = index.get(key);
		if (bucket) bucket.push(item);
		else index.set(key, [item]);
	}
	return index;
}

function findCompanionMdds(mdxPath: string): string[] {
	const stem = mdxPath.replace(/\.mdx$/i, "");
	const found: string[] = [];
	if (existsSync(`${stem}.mdd`)) found.push(`${stem}.mdd`);
	for (let i = 1; existsSync(`${stem}.${i}.mdd`); i++) found.push(`${stem}.${i}.mdd`);
	return found;
}

export class Dictionary {
	private mdx: MDX;
	private index: Map<string, KeyItem[]>;
	private mdds: { file: MDD; index: Map<string, KeyItem[]> }[] | null = null;
	private mddPaths: string[];
	private folder: string;

	constructor(readonly name: string, mdxPath: string, mddPaths: string[] = []) {
		this.mdx = new MDX(mdxPath);
		this.index = buildIndex(this.mdx.keywordList, normalizeKey);
		this.folder = path.dirname(path.resolve(mdxPath));
		this.mddPaths = mddPaths.length > 0 ? mddPaths : findCompanionMdds(mdxPath);
	}

	get size(): number {
		return this.mdx.keywordList.length;
	}

	lookup(word: string): Entry[] {
		const entries: Entry[] = [];
		const seen = new Set<string>();
		const visit = (query: string, depth: number) => {
			const items = this.index.get(normalizeKey(query)) ?? [];
			// Entries spelled exactly like the query ("Polish" vs "polish") come first.
			const ordered = [...items].sort((a, b) => Number(b.keyText === query) - Number(a.keyText === query));
			for (const item of ordered) {
				const html = (this.mdx.fetch(item).definition ?? "").replace(/\0+$/, "").trim();
				if (!html) continue;
				if (html.startsWith("@@@LINK=")) {
					const target = html.slice("@@@LINK=".length).split(/[\r\n\0]/)[0].trim();
					if (depth < MAX_REDIRECTS) visit(target, depth + 1);
				} else if (!seen.has(html)) {
					seen.add(html);
					entries.push({ headword: item.keyText, html: this.applyStyleSheet(html) });
				}
			}
		};
		visit(word, 0);
		return entries;
	}

	/** Expands the compact `1`-style tags that some MDX files define in their header. */
	private applyStyleSheet(html: string): string {
		const sheet = this.mdx.header["StyleSheet"];
		if (!sheet || typeof sheet === "string") return html;
		const parts = html.split(/`(\d+)`/);
		let result = parts[0];
		for (let i = 1; i < parts.length; i += 2) {
			const [open = "", close = ""] = sheet[parts[i]] ?? [];
			result += open + parts[i + 1] + close;
		}
		return result;
	}

	/** Finds a stylesheet, image or sound in the MDD files, then in the dictionary folder. */
	resource(name: string): Buffer | null {
		this.mdds ??= this.mddPaths.flatMap((file) => {
			try {
				const mdd = new MDD(file);
				return [{ file: mdd, index: buildIndex(mdd.keywordList, normalizeResourceKey) }];
			} catch (error) {
				console.error(`Word Peek: could not open ${file}`, error);
				return [];
			}
		});
		const key = normalizeResourceKey(name);
		for (const { file, index } of this.mdds) {
			const item = index.get(key)?.[0];
			if (item) return Buffer.from(file.lookupRecordByKeyBlock(item));
		}

		const onDisk = path.resolve(this.folder, name.replace(/^[\\/]+/, ""));
		const inside = !path.relative(this.folder, onDisk).startsWith("..");
		if (inside && ASSET_EXTENSIONS.test(onDisk) && existsSync(onDisk) && statSync(onDisk).isFile()) {
			return readFileSync(onDisk);
		}
		return null;
	}

	close(): void {
		this.mdx.close();
		for (const { file } of this.mdds ?? []) file.close();
		this.mdds = null;
	}
}

export interface LoadStatus {
	ok: boolean;
	message: string;
}

export class DictionaryManager {
	private loaded = new Map<string, Dictionary>();
	private failed = new Map<string, string>();

	constructor(
		private configs: () => DictionaryConfig[],
		private resolvePath: (file: string) => string,
	) {}

	private key(config: DictionaryConfig): string {
		return JSON.stringify([config.name, config.mdxPath, config.mddPaths]);
	}

	/** Opens a dictionary on first use. Large files take a few seconds. */
	private open(config: DictionaryConfig): Dictionary | null {
		const key = this.key(config);
		const existing = this.loaded.get(key);
		if (existing) return existing;
		if (this.failed.has(key)) return null;
		try {
			const mdds = config.mddPaths.split(";").map((p) => p.trim()).filter(Boolean);
			const name = config.name || path.basename(config.mdxPath, path.extname(config.mdxPath));
			const dictionary = new Dictionary(name, this.resolvePath(config.mdxPath), mdds.map(this.resolvePath));
			this.loaded.set(key, dictionary);
			return dictionary;
		} catch (error) {
			console.error(`Word Peek: could not open ${config.mdxPath}`, error);
			this.failed.set(key, error instanceof Error ? error.message : String(error));
			return null;
		}
	}

	active(): Dictionary[] {
		return this.configs()
			.filter((config) => config.enabled && config.mdxPath)
			.flatMap((config) => this.open(config) ?? []);
	}

	status(config: DictionaryConfig): LoadStatus | null {
		const key = this.key(config);
		const dictionary = this.loaded.get(key);
		if (dictionary) return { ok: true, message: `Loaded, ${dictionary.size.toLocaleString()} entries` };
		const error = this.failed.get(key);
		return error === undefined ? null : { ok: false, message: `Could not load: ${error}` };
	}

	reset(): void {
		for (const dictionary of this.loaded.values()) dictionary.close();
		this.loaded.clear();
		this.failed.clear();
	}
}
