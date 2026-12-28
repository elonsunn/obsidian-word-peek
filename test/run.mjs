import { execFileSync } from "node:child_process";
import * as esbuild from "esbuild";
import { ownLzo } from "../build-options.mjs";

await esbuild.build({
	entryPoints: ["src/dictionary.ts", "src/words.ts", "src/lzo.ts"],
	bundle: true,
	outdir: "test/.out",
	outExtension: { ".js": ".cjs" },
	platform: "node",
	format: "cjs",
	plugins: [ownLzo],
});
execFileSync(process.execPath, ["--test", "test/unit.test.mjs"], { stdio: "inherit" });
execFileSync(process.execPath, ["test/ui.mjs"], { stdio: "inherit" });
execFileSync(process.execPath, ["test/smoke.mjs"], { stdio: "inherit" });
