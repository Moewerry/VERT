const CACHE_NAME = "vert-wasm-cache-v8";
let coepCredentialless = false;
let manifestPromise;
let cleanupPromise;
const pendingAssets = new Map();

function shouldCacheUrl(value) {
	const url = new URL(value);
	return (
		url.origin === self.location.origin &&
		url.pathname.startsWith("/_app/immutable/") &&
		(url.pathname.endsWith(".wasm") ||
			(url.pathname.includes("/workers/") &&
				url.pathname.endsWith(".js")) ||
			/\/ffmpeg-core[^/]*\.js$/.test(url.pathname))
	);
}

async function loadManifest(refresh = false) {
	if (!manifestPromise || refresh) {
		manifestPromise = fetch("/engine-assets.json", { cache: "no-cache" })
			.then((response) => {
				if (!response.ok) throw new Error("Asset manifest unavailable");
				return response.json();
			})
			.then((manifest) => {
				const assets = manifest.assets;
				if (
					!assets ||
					typeof assets !== "object" ||
					Array.isArray(assets) ||
					!Object.entries(assets).every(
						([path, metadata]) =>
							path.startsWith("/_app/immutable/") &&
							shouldCacheUrl(
								new URL(path, self.location.origin).href,
							) &&
							metadata &&
							Number.isSafeInteger(metadata.size) &&
							metadata.size >= 0 &&
							/^[a-f0-9]{64}$/.test(metadata.sha256),
					)
				)
					throw new Error("Invalid asset manifest");
				return assets;
			})
			.catch((error) => {
				manifestPromise = undefined;
				console.warn("[SW] asset validation unavailable", error);
				return {};
			});
	}
	return manifestPromise;
}

async function metadataFor(path) {
	const assets = await loadManifest();
	if (assets[path]) return assets[path];
	// The page may have been updated while this worker was already running.
	return (await loadManifest(true))[path];
}

function cleanupEngineCaches() {
	if (cleanupPromise) return cleanupPromise;
	cleanupPromise = (async () => {
		// Refresh even when sw.js has not changed between site deployments.
		const assets = await loadManifest(true);
		// An unavailable, invalid or empty manifest must never wipe usable tools.
		if (!Object.keys(assets).length) return;
		const isCurrentAsset = (request) => {
			const url = new URL(request.url);
			return (
				url.origin === self.location.origin &&
				Object.prototype.hasOwnProperty.call(assets, url.pathname)
			);
		};
		const cache = await caches.open(CACHE_NAME);
		// Reuse current resources across cache schema changes, without carrying
		// obsolete build files forward. Bytes are verified when next requested.
		for (const name of await caches.keys()) {
			if (name === CACHE_NAME || !name.startsWith("vert-wasm-cache"))
				continue;
			const old = await caches.open(name);
			for (const request of await old.keys()) {
				if (isCurrentAsset(request) && !(await cache.match(request))) {
					const response = await old.match(request);
					if (response) await cache.put(request, response);
				}
			}
			await caches.delete(name);
		}
		for (const request of await cache.keys()) {
			if (!isCurrentAsset(request)) await cache.delete(request);
		}
	})()
		.catch((error) => console.warn("[SW] cache cleanup skipped", error))
		.finally(() => {
			cleanupPromise = undefined;
		});
	return cleanupPromise;
}

async function validatedResponse(response, path, metadata) {
	if (
		!response.ok ||
		response.status === 206 ||
		(response.headers.get("content-type") || "").includes("text/html")
	) {
		throw new Error("Invalid asset response");
	}
	const bytes = await response.arrayBuffer();
	if (
		path.endsWith(".wasm") &&
		(bytes.byteLength < 8 ||
			new DataView(bytes).getUint32(0) !== 0x0061736d)
	) {
		throw new Error("Invalid WASM asset");
	}
	if (metadata) {
		if (bytes.byteLength !== metadata.size)
			throw new Error("Incomplete asset");
		if (!self.crypto || !self.crypto.subtle)
			throw new Error("Asset verification unavailable");
		const digest = await self.crypto.subtle.digest("SHA-256", bytes);
		const hash = Array.from(new Uint8Array(digest), (byte) =>
			byte.toString(16).padStart(2, "0"),
		).join("");
		if (hash !== metadata.sha256)
			throw new Error("Asset checksum mismatch");
	}
	// Fetch has already decoded Content-Encoding. Cache the decoded bytes and
	// their actual size, so Safari and Chromium receive consistent responses.
	const headers = new Headers(response.headers);
	headers.delete("content-encoding");
	headers.set("content-length", String(bytes.byteLength));
	return new Response(bytes, { status: 200, headers });
}

async function notifyDownload(request, clientId) {
	try {
		if (!self.clients?.matchAll) return;
		const source = clientId ? await self.clients.get(clientId) : null;
		const message = {
			type: "ENGINE_ASSET_DOWNLOAD",
			url: request.url,
			initiator: source?.url || "",
			referrer: request.referrer,
		};
		if (source?.type === "window") {
			source.postMessage(message);
		} else {
			// Dedicated workers fetch their own modules and WASM. Their entry
			// URL lets the page attribute these requests to the correct engine.
			for (const client of await self.clients.matchAll({
				type: "window",
			}))
				client.postMessage(message);
		}
	} catch (error) {
		console.warn("[SW] download status notification unavailable", error);
	}
}

async function loadAsset(request, clientId) {
	const url = new URL(request.url);
	url.searchParams.delete("vert_raw");
	const path = url.pathname;
	const key = url.href;
	const metadata = await metadataFor(path);
	let cache;
	try {
		cache = await caches.open(CACHE_NAME);
	} catch (error) {
		console.warn("[SW] cache unavailable; using network", error);
	}
	if (cache && metadata && self.crypto && self.crypto.subtle) {
		try {
			const cached = await cache.match(key);
			if (cached) {
				return await validatedResponse(cached, path, metadata);
			}
		} catch (error) {
			// Cache reads/deletes can fail in restricted browser storage modes.
			try {
				await cache.delete(key);
			} catch {
				/* Network remains usable. */
			}
			console.warn(
				"[SW] replacing unavailable or invalid cached asset",
				path,
				error,
			);
		}
	}
	// A verified cache hit returned above; only real network transfers reach here.
	await notifyDownload(request, clientId);
	let failure;
	for (let attempt = 0; attempt < 2; attempt++) {
		try {
			const target = new URL(url);
			if (attempt) target.searchParams.set("vert_raw", "1");
			const headers = new Headers(request.headers);
			headers.delete("if-none-match");
			headers.delete("if-modified-since");
			headers.delete("range");
			const response = await fetch(
				new Request(target.href, {
					credentials: "same-origin",
					cache: "reload",
					headers,
				}),
			);
			// If a browser cannot hash, keep loading without persistent cache.
			const verifiable = metadata && self.crypto && self.crypto.subtle;
			const verified = await validatedResponse(
				response,
				path,
				verifiable ? metadata : undefined,
			);
			if (cache && verifiable) {
				try {
					await cache.put(key, verified.clone());
				} catch (error) {
					console.warn(
						"[SW] cache write failed; asset remains usable",
						error,
					);
				}
			}
			return verified;
		} catch (error) {
			failure = error;
		}
	}
	throw failure;
}

function getAsset(request, clientId) {
	const url = new URL(request.url);
	url.searchParams.delete("vert_raw");
	const key = url.href;
	if (!pendingAssets.has(key)) {
		const pending = loadAsset(request, clientId).finally(() =>
			pendingAssets.delete(key),
		);
		pendingAssets.set(key, pending);
	}
	return pendingAssets.get(key).then((response) => response.clone());
}

function withCrossOriginIsolation(response) {
	if (response.status === 0) return response;
	const headers = new Headers(response.headers);
	headers.set(
		"Cross-Origin-Embedder-Policy",
		coepCredentialless ? "credentialless" : "require-corp",
	);
	if (!coepCredentialless)
		headers.set("Cross-Origin-Resource-Policy", "cross-origin");
	headers.set("Cross-Origin-Opener-Policy", "same-origin");
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

self.addEventListener("install", (event) =>
	event.waitUntil(self.skipWaiting()),
);
self.addEventListener("activate", (event) => {
	event.waitUntil(cleanupEngineCaches().then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
	const request = event.request;
	if (
		request.method !== "GET" ||
		(request.cache === "only-if-cached" && request.mode !== "same-origin")
	)
		return;
	if (request.mode === "navigate") event.waitUntil(cleanupEngineCaches());
	const response = shouldCacheUrl(request.url)
		? getAsset(request, event.clientId)
		: fetch(request);
	event.respondWith(response.then(withCrossOriginIsolation));
	// Keep validation and cache writes alive until complete, including on iOS.
	event.waitUntil(response.then(() => undefined).catch(() => undefined));
});

self.addEventListener("message", (e) => {
	if (!e.data) return;
	const type = e.data.type;
	const port = e.ports?.[0];

	if (type === "coepCredentialless") {
		coepCredentialless = e.data.value === true;
		return;
	}

	if (type === "GET_CACHE_INFO") {
		if (!port) return;
		e.waitUntil(
			caches.open(CACHE_NAME).then(async (cache) => {
				const keys = await cache.keys();
				let totalSize = 0;
				const files = [];

				for (const request of keys) {
					try {
						const response = await cache.match(request);
						if (response) {
							const blob = await response.blob();
							const size = blob.size;
							totalSize += size;

							files.push({
								url: request.url,
								size: size,
								type:
									response.headers.get("content-type") ||
									"unknown",
							});
						}
					} catch (err) {
						console.warn(
							"[SW] failed to get info for cached file:",
							request.url,
							err,
						);
					}
				}

				port.postMessage({
					totalSize,
					fileCount: files.length,
					files,
				});
			}),
		);
	}

	if (type === "CLEAR_CACHE") {
		if (!port) return;
		e.waitUntil(
			caches
				.delete(CACHE_NAME)
				.then(() => {
					console.log("[SW] cache cleared");
					return caches.open(CACHE_NAME);
				})
				.then(() => {
					port.postMessage({ success: true });
				})
				.catch((err) => {
					console.error("[SW] failed to clear cache:", err);
					port.postMessage({
						success: false,
						error: err.message,
					});
				}),
		);
	}
});
