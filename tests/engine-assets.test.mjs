import assert from "node:assert/strict";
import { createHash, webcrypto } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(
	new URL("../static/sw.js", import.meta.url),
	"utf8",
);
const origin = "https://vert.test";
const wasm = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]);
const paths = [
	"/_app/immutable/assets/pandoc.test.wasm",
	"/_app/immutable/workers/pandoc-test.js",
];
const contents = [wasm, new TextEncoder().encode("self.onmessage=()=>{};")];
const assets = Object.fromEntries(
	paths.map((path, index) => [
		path,
		{
			size: contents[index].length,
			sha256: createHash("sha256").update(contents[index]).digest("hex"),
		},
	]),
);
function environment(options = {}) {
	const stored = new Map();
	const calls = [];
	const notifications = [];
	const listeners = {};
	const stores = new Map();
	const cacheFor = (stored) => ({
		async match(request) {
			return stored
				.get(typeof request === "string" ? request : request.url)
				?.clone();
		},
		async put(request, response) {
			if (options.quota) throw new Error("quota");
			stored.set(
				typeof request === "string" ? request : request.url,
				response.clone(),
			);
		},
		async delete(request) {
			return stored.delete(
				typeof request === "string" ? request : request.url,
			);
		},
		async keys() {
			return [...stored.keys()].map((url) => new Request(url));
		},
	});
	const context = vm.createContext({
		self: {
			location: { origin },
			crypto: webcrypto,
			clients: {
				async claim() {},
				async matchAll() {
					return [
						{
							postMessage(message) {
								notifications.push(message);
							},
						},
					];
				},
				async get() {
					return null;
				},
			},
			addEventListener: (type, fn) => (listeners[type] = fn),
		},
		crypto: webcrypto,
		URL,
		Headers,
		Request,
		Response,
		Uint8Array,
		DataView,
		Map,
		Array,
		console: { warn() {}, log() {} },
		caches: {
			async open(name) {
				if (!stores.has(name)) stores.set(name, new Map());
				return cacheFor(stores.get(name));
			},
			async keys() {
				return [...stores.keys()];
			},
			async delete(name) {
				return stores.delete(name);
			},
		},
		fetch: async (request) => {
			const url =
				typeof request === "string"
					? new URL(request, origin)
					: new URL(request.url);
			calls.push(url.pathname + url.search);
			if (url.pathname === "/engine-assets.json") {
				if (options.manifestUnavailable) throw new Error("offline");
				return Response.json(options.manifest ?? { assets });
			}
			if (options.failCompressed && !url.searchParams.has("vert_raw"))
				throw new TypeError("decode failed");
			if (options.html)
				return new Response("<html>fallback</html>", {
					headers: { "content-type": "text/html" },
				});
			if (options.partial)
				return new Response(wasm.slice(0, 4), { status: 206 });
			const index = paths.indexOf(url.pathname);
			return new Response(contents[index], {
				headers: {
					"content-type":
						index === 0 ? "application/wasm" : "text/javascript",
					"content-encoding": "gzip",
					"content-length": "3",
				},
			});
		},
	});
	vm.runInContext(source, context);
	stores.set(vm.runInContext("CACHE_NAME", context), stored);
	const activate = async () => {
		let lifetime;
		listeners.activate({ waitUntil: (value) => (lifetime = value) });
		await lifetime;
	};
	const get = async (path, navigate = false) => {
		let response;
		const lifetimes = [];
		const request = new Request(origin + path);
		if (navigate)
			Object.defineProperty(request, "mode", { value: "navigate" });
		listeners.fetch({
			request,
			respondWith: (value) => (response = value),
			waitUntil: (value) => lifetimes.push(value),
		});
		const result = await response;
		await Promise.all(lifetimes);
		return result;
	};
	return { stored, stores, calls, get, activate, context, notifications };
}

test("cleanup removes obsolete builds, preserving every current engine variant and unrelated caches", async () => {
	const env = environment();
	const obsolete = origin + "/_app/immutable/assets/pandoc.old.wasm";
	env.stored.set(obsolete, new Response(wasm));
	env.stored.set(origin + paths[0], new Response(wasm));
	env.stores.set(
		"vert-wasm-cache-v7",
		new Map([
			[obsolete, new Response(wasm)],
			[origin + paths[1], new Response(contents[1])],
		]),
	);
	const unrelated = new Map([[origin + "/other", new Response("keep")]]);
	env.stores.set("other-site-cache", unrelated);
	await env.activate();
	assert.deepEqual(
		[...env.stored.keys()].sort(),
		paths.map((p) => origin + p).sort(),
	);
	assert.equal(env.stores.has("vert-wasm-cache-v7"), false);
	assert.equal(env.stores.get("other-site-cache"), unrelated);
	assert.deepEqual(env.calls, ["/engine-assets.json"]);
	await env.get(paths[0]);
	await env.get(paths[1]);
	assert.deepEqual(env.calls, ["/engine-assets.json"]);
});

for (const options of [
	{ manifestUnavailable: true },
	{ manifest: {} },
	{ manifest: { assets: {} } },
	{ manifest: { assets: { [paths[0]]: { size: 8, sha256: "invalid" } } } },
])
	test(`cleanup preserves existing caches with an unusable manifest: ${JSON.stringify(options)}`, async () => {
		const env = environment(options);
		const obsolete = origin + "/_app/immutable/assets/old.wasm";
		env.stored.set(obsolete, new Response(wasm));
		env.stores.set(
			"vert-wasm-cache-v7",
			new Map([[obsolete, new Response(wasm)]]),
		);
		await env.activate();
		assert.equal(env.stored.has(obsolete), true);
		assert.equal(env.stores.has("vert-wasm-cache-v7"), true);
	});

test("navigation cleans replaced assets even when the service worker script is unchanged", async () => {
	const options = {};
	const env = environment(options);
	await env.get(paths[0]);
	await env.get(paths[1]);
	options.manifest = { assets: { [paths[1]]: assets[paths[1]] } };
	await env.get("/", true);
	assert.deepEqual([...env.stored.keys()], [origin + paths[1]]);
	// No engine was fetched as part of cleanup.
	assert.equal(env.calls.filter((p) => p === paths[0]).length, 1);
	assert.equal(env.calls.filter((p) => p === paths[1]).length, 1);
	await env.get(paths[1]);
	assert.equal(env.calls.filter((p) => p === paths[1]).length, 1);
});

test("cleanup failing to migrate a current asset leaves its old cache available", async () => {
	const env = environment({ quota: true });
	env.stores.set(
		"vert-wasm-cache-v7",
		new Map([[origin + paths[0], new Response(wasm)]]),
	);
	await env.activate();
	assert.equal(env.stores.has("vert-wasm-cache-v7"), true);
});

test("loading the site does not fetch or initialize any engine", () =>
	assert.deepEqual(environment().calls, []));
test("cold load stores validated decoded bytes; warm load needs no asset download", async () => {
	const env = environment();
	const cold = await env.get(paths[0]);
	assert.deepEqual(new Uint8Array(await cold.arrayBuffer()), wasm);
	assert.equal(cold.headers.get("content-encoding"), null);
	assert.equal(cold.headers.get("content-length"), "8");
	await env.get(paths[0]);
	assert.equal(env.calls.filter((p) => p === paths[0]).length, 1);
});
test("missing asset fetches only that file, preserving valid sibling files", async () => {
	const env = environment();
	await env.get(paths[0]);
	await env.get(paths[1]);
	env.stored.delete(origin + paths[1]);
	env.calls.length = 0;
	await env.get(paths[0]);
	await env.get(paths[1]);
	assert.deepEqual(env.calls, [paths[1]]);
});
for (const mode of ["truncated", "same-size-corruption", "HTML"])
	test(`${mode} cached bytes are replaced from network`, async () => {
		const env = environment();
		await env.get(paths[0]);
		env.calls.length = 0;
		const bad =
			mode === "truncated"
				? wasm.slice(0, 4)
				: mode === "HTML"
					? "<html>fallback</html>"
					: new Uint8Array([0, 97, 115, 109, 1, 0, 0, 1]);
		env.stored.set(origin + paths[0], new Response(bad));
		const response = await env.get(paths[0]);
		assert.deepEqual(new Uint8Array(await response.arrayBuffer()), wasm);
		assert.deepEqual(env.calls, [paths[0]]);
	});
test("failed compressed transfer retries the original uncompressed asset automatically", async () => {
	const env = environment({ failCompressed: true });
	await env.get(paths[0]);
	assert.equal(env.calls.at(-1), paths[0] + "?vert_raw=1");
});
for (const option of ["html", "partial"])
	test(`${option} network response is never accepted or cached`, async () => {
		const env = environment({ [option]: true });
		await assert.rejects(env.get(paths[0]));
		assert.equal(env.stored.size, 0);
	});
test("cache quota failure never blocks a valid engine download", async () => {
	const env = environment({ quota: true });
	const response = await env.get(paths[0]);
	assert.equal((await response.arrayBuffer()).byteLength, 8);
});
test("concurrent requests for the same engine share one transfer", async () => {
	const env = environment();
	await Promise.all([env.get(paths[0]), env.get(paths[0])]);
	assert.equal(env.calls.filter((p) => p === paths[0]).length, 1);
});

test("timeouts and cancellation work without native timeout/any/reason helpers", async () => {
	const ts = await import("typescript");
	const code = await readFile(
		new URL("../src/lib/util/abort.ts", import.meta.url),
		"utf8",
	);
	class LegacySignal extends EventTarget {
		aborted = false;
	}
	class LegacyController {
		signal = new LegacySignal();
		abort() {
			this.signal.aborted = true;
			this.signal.dispatchEvent(new Event("abort"));
		}
	}
	const exports = {};
	const sandbox = vm.createContext({
		exports,
		AbortController: LegacyController,
		DOMException,
		Map,
		setTimeout,
		clearTimeout,
	});
	vm.runInContext(
		ts.transpileModule(code, {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
			},
		}).outputText,
		sandbox,
	);
	const timeout = exports.timeoutSignal(5);
	await new Promise((resolve) =>
		timeout.addEventListener("abort", resolve, { once: true }),
	);
	assert.equal(timeout.reason.name, "TimeoutError");
	const source = new LegacyController();
	const combined = exports.anySignal([source.signal]);
	source.abort();
	assert.equal(combined.aborted, true);
});

test("build preparation generates matching gzip bytes and integrity metadata", async () => {
	const { mkdtemp, mkdir, writeFile, rm } = await import("node:fs/promises");
	const { tmpdir } = await import("node:os");
	const { join } = await import("node:path");
	const { execFileSync } = await import("node:child_process");
	const { gunzipSync } = await import("node:zlib");
	const root = await mkdtemp(join(tmpdir(), "vert-assets-test-"));
	try {
		const directory = join(root, "_app", "immutable", "assets");
		await mkdir(directory, { recursive: true });
		const path = join(directory, "engine.test.wasm");
		await writeFile(path, wasm);
		execFileSync(process.execPath, [
			"scripts/prepare-engine-assets.mjs",
			root,
		]);
		assert.deepEqual(
			new Uint8Array(gunzipSync(await readFile(path + ".gz"))),
			wasm,
		);
		const manifest = JSON.parse(
			await readFile(join(root, "engine-assets.json"), "utf8"),
		);
		assert.equal(
			manifest.assets["/_app/immutable/assets/engine.test.wasm"].size,
			wasm.length,
		);
		assert.equal(
			manifest.assets["/_app/immutable/assets/engine.test.wasm"].sha256,
			createHash("sha256").update(wasm).digest("hex"),
		);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

test("warm cache does not announce a download; missing and damaged assets do", async () => {
	const env = environment();
	await env.get(paths[0]);
	assert.equal(env.notifications.length, 1);
	assert.equal(env.notifications[0].type, "ENGINE_ASSET_DOWNLOAD");
	env.notifications.length = 0;
	await env.get(paths[0]);
	assert.equal(env.notifications.length, 0);
	env.stored.delete(origin + paths[0]);
	await env.get(paths[0]);
	assert.equal(env.notifications.length, 1);
	env.notifications.length = 0;
	env.stored.set(origin + paths[0], new Response(wasm.slice(0, 4)));
	await env.get(paths[0]);
	assert.equal(env.notifications.length, 1);
});

test("loading indicators react only to downloads belonging to their engine", async () => {
	const ts = await import("typescript");
	const code = await readFile(
		new URL("../src/lib/util/engine-downloads.ts", import.meta.url),
		"utf8",
	);
	const listeners = new Set();
	const worker = {
		controller: {},
		addEventListener(type, fn) {
			listeners.add(fn);
		},
		removeEventListener(type, fn) {
			listeners.delete(fn);
		},
	};
	const exports = {};
	const sandbox = vm.createContext({
		exports,
		navigator: { serviceWorker: worker },
		location: { href: origin + "/convert" },
		URL,
	});
	vm.runInContext(
		ts.transpileModule(code, {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
			},
		}).outputText,
		sandbox,
	);
	let count = 0;
	let urls = [origin + paths[0]];
	const stop = exports.watchEngineDownloads(
		() => urls,
		() => count++,
	);
	const emit = (data) =>
		[...listeners].forEach((listener) => listener({ data }));
	emit({
		type: "ENGINE_ASSET_DOWNLOAD",
		url: origin + "/_app/immutable/assets/ffmpeg-core.test.wasm",
	});
	assert.equal(count, 0);
	emit({
		type: "ENGINE_ASSET_DOWNLOAD",
		url: origin + paths[0] + "?vert_raw=1",
	});
	assert.equal(count, 1);
	urls = [origin + paths[1]];
	emit({
		type: "ENGINE_ASSET_DOWNLOAD",
		url: origin + "/_app/immutable/workers/chunks/shared.js",
		initiator: origin + paths[1],
	});
	assert.equal(count, 2);
	stop();
	emit({ type: "ENGINE_ASSET_DOWNLOAD", url: origin + paths[1] });
	assert.equal(count, 2);
	worker.controller = null;
	assert.equal(
		exports.watchEngineDownloads(
			() => urls,
			() => {},
		),
		null,
	);
});
