// Writes small but real MDict v2.0 files (.mdx / .mdd) for tests and manual trials.
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { WORDS } from "./records.mjs";

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const u32 = (n, le) => { const b = Buffer.alloc(4); le ? b.writeUInt32LE(n) : b.writeUInt32BE(n); return b; };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return b; };
const zlibBlock = (data) => Buffer.concat([Buffer.from([2, 0, 0, 0]), Buffer.alloc(4), deflateSync(data)]);

export function writeMdict(file, records, { mdd = false, packed = zlibBlock } = {}) {
	const encoding = mdd ? "utf16le" : "utf8";
	const nul = Buffer.alloc(mdd ? 2 : 1);
	const sorted = [...records].sort((a, b) => a[0].localeCompare(b[0]));
	const bodies = sorted.map(([, v]) => (mdd ? Buffer.from(v) : Buffer.from(`${v}\0`, "utf8")));

	let offset = 0;
	const keyBlock = Buffer.concat(sorted.flatMap(([key], i) => {
		const entry = [u64(offset), Buffer.from(key, encoding), nul];
		offset += bodies[i].length;
		return entry;
	}));
	const keyBlockPacked = packed(keyBlock);
	const boundary = (key) => [u16(key.length), Buffer.from(key, encoding), nul];
	const info = Buffer.concat([
		u64(sorted.length), ...boundary(sorted[0][0]), ...boundary(sorted.at(-1)[0]),
		u64(keyBlockPacked.length), u64(keyBlock.length),
	]);
	const infoPacked = zlibBlock(info);

	const recordData = Buffer.concat(bodies);
	const recordPacked = packed(recordData);
	const header = Buffer.from(
		mdd
			? '<Library_Data GeneratedByEngineVersion="2.0" RequiredEngineVersion="2.0" Encrypted="0"/>\r\n\0'
			: '<Dictionary GeneratedByEngineVersion="2.0" RequiredEngineVersion="2.0" Encrypted="0" Encoding="UTF-8" Format="Html" KeyCaseSensitive="No" StripKey="Yes"/>\r\n\0',
		"utf16le",
	);

	writeFileSync(file, Buffer.concat([
		u32(header.length), header, u32(0, true),
		u64(1), u64(sorted.length), u64(info.length), u64(infoPacked.length), u64(keyBlockPacked.length), u32(0),
		infoPacked, keyBlockPacked,
		u64(1), u64(sorted.length), u64(16), u64(recordPacked.length),
		u64(recordPacked.length), u64(recordData.length),
		recordPacked,
	]));
}

export const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64");


export function writeFixtures(folder) {
	writeMdict(`${folder}/demo.mdx`, WORDS);
	writeMdict(`${folder}/demo.mdd`, [
		["\\demo.css", Buffer.from('.hw { color: rgb(0, 0, 255) } @import url("https://example.invalid/a.css");')],
		["\\img\\dot.png", PNG],
	], { mdd: true });
}
