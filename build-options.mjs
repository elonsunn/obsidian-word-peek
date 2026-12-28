// Shared by the plugin build and the tests.
import path from "node:path";

/** Replaces the LZO module of js-mdict with src/lzo.ts, so its code is never bundled. */
export const ownLzo = {
	name: "own-lzo",
	setup(build) {
		build.onResolve({ filter: /lzo1x-wrapper\.js$/ }, () => ({ path: path.resolve("src/lzo.ts") }));
	},
};
