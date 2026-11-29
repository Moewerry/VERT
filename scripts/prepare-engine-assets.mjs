import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const root = resolve(process.argv[2] ?? "build");
const assets = {};

async function visit(directory) {
	for (const entry of await readdir(directory, { withFileTypes: true })) {
		const path = join(directory, entry.name);
		if (entry.isDirectory()) {
			await visit(path);
			continue;
		}
		const url = `/${relative(root, path).split("\\").join("/")}`;
		if (
			!url.endsWith(".wasm") &&
			!(url.includes("/workers/") && url.endsWith(".js")) &&
			!/\/ffmpeg-core[^/]*\.js$/.test(url)
		)
			continue;
		const bytes = await readFile(path);
		assets[url] = {
			size: bytes.length,
			sha256: createHash("sha256").update(bytes).digest("hex"),
		};
		await writeFile(`${path}.gz`, gzipSync(bytes, { level: 6 }));
	}
}

await visit(join(root, "_app", "immutable"));
await writeFile(join(root, "engine-assets.json"), JSON.stringify({ assets }));
console.log(
	`Prepared ${Object.keys(assets).length} engine assets for compressed delivery and cache validation.`,
);
