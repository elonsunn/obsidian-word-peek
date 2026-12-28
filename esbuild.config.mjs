import { readFileSync } from "node:fs";
import esbuild from "esbuild";
import { builtinModules } from "node:module";
import { ownLzo } from "./build-options.mjs";

const watch = process.argv.includes("--watch");
const context = await esbuild.context({
	entryPoints: ["src/main.ts"],
	bundle: true,
	outfile: "main.js",
	format: "cjs",
	platform: "node",
	target: "es2022",
	external: ["obsidian", "electron", "node:*", ...builtinModules],
	sourcemap: watch ? "inline" : false,
	logLevel: "info",
	plugins: [ownLzo],
	// The licenses of bundled code require their notices to travel with it.
	banner: {
		js: `/*! Word Peek, MIT License.\n\n${readFileSync("THIRD_PARTY_NOTICES.md", "utf8").replaceAll("*/", "* /")}*/`,
	},
});

if (watch) {
	await context.watch();
} else {
	await context.rebuild();
	await context.dispose();
}
