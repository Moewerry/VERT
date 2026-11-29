// A loading engine can be entirely local. Only the service worker, after
// validating an asset, knows whether a real download is necessary.
export function watchEngineDownloads(
	assetUrls: () => string[],
	onDownload: () => void,
): (() => void) | null {
	if (
		typeof navigator === "undefined" ||
		!("serviceWorker" in navigator) ||
		!navigator.serviceWorker.controller
	)
		return null;

	const path = (url: string) =>
		new URL(url, location.href).href.split("?")[0];
	const listener = (event: MessageEvent) => {
		if (event.data?.type !== "ENGINE_ASSET_DOWNLOAD") return;
		const sources = [
			event.data.url,
			event.data.initiator,
			event.data.referrer,
		]
			.filter(
				(value): value is string =>
					typeof value === "string" && !!value,
			)
			.map(path);
		if (assetUrls().some((url) => sources.includes(path(url))))
			onDownload();
	};
	navigator.serviceWorker.addEventListener("message", listener);
	return () =>
		navigator.serviceWorker.removeEventListener("message", listener);
}
