import { browser } from "$app/env";

const sharedDownloads: Record<string, string> = {
	"ffmpeg-image": "ffmpeg",
	"spessasynth-midi": "spessasynth",
	"spessasynth-soundfont": "spessasynth",
};

const cachedWasm: Record<string, RegExp> = {
	ffmpeg: /\/ffmpeg-core[^/]*\.wasm$/,
	imagemagick: /\/magick[^/]*\.wasm$/,
	libvips: /\/vips[^/]*\.wasm$/,
	pandoc: /\/pandoc[^/]*\.wasm$/,
};

const resourceName = (converter: string) =>
	sharedDownloads[converter] ?? converter;
const storageKey = (resource: string) =>
	`vert:converter-downloaded:${resource}`;
const downloaded = new Set<string>();

export async function hasDownloadHistory(converter: string): Promise<boolean> {
	if (!browser) return true;
	const resource = resourceName(converter);
	if (downloaded.has(resource)) return true;

	try {
		if (localStorage.getItem(storageKey(resource)) === "1") return true;
	} catch {
		// Conversion can still work when browser storage is blocked.
	}

	// Recognize downloads cached before the history was introduced.
	const pattern = cachedWasm[resource];
	if (!pattern || !("caches" in window)) return false;
	try {
		const names = await caches.keys();
		for (const name of names) {
			if (!name.startsWith("vert-wasm-cache")) continue;
			const cache = await caches.open(name);
			for (const request of await cache.keys()) {
				if (!pattern.test(new URL(request.url).pathname)) continue;
				const response = await cache.match(request);
				if (
					response?.ok &&
					!response.headers.get("Content-Type")?.includes("text/html")
				) {
					return true;
				}
			}
		}
	} catch {
		// Cache Storage may be unavailable even when downloads are supported.
	}
	return false;
}

export function recordDownload(converter: string): void {
	if (!browser) return;
	const resource = resourceName(converter);
	downloaded.add(resource);
	try {
		localStorage.setItem(storageKey(resource), "1");
	} catch {
		// The in-memory record still applies to the current page.
	}
}
