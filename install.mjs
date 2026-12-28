// Copies the built plugin into a vault: node install.mjs <vault folder>
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import path from "node:path";

const vault = process.argv[2];
if (!vault || !existsSync(path.join(vault, ".obsidian"))) {
	console.error("Usage: node install.mjs <vault folder containing .obsidian>");
	process.exit(1);
}
const target = path.join(vault, ".obsidian", "plugins", "word-peek");
mkdirSync(target, { recursive: true });
for (const file of ["main.js", "manifest.json", "styles.css"]) copyFileSync(file, path.join(target, file));
console.log(`Installed to ${target}`);
