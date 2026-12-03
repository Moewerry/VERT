export const APP_CENTER_URL = "https://example.com/apps";
const RETURN_PARAM = "app_center_return";
const RETURN_KEY = "vert.app-center.return";

function validateReturnUrl(value: string | null): string | null {
	if (!value) return null;
	try {
		const url = new URL(value);
		const localPage = ["localhost", "127.0.0.1"].includes(
			window.location.hostname,
		);
		const localReturn =
			localPage &&
			["localhost", "127.0.0.1"].includes(url.hostname) &&
			url.protocol === "http:";
		if (url.origin !== "https://example.com" && !localReturn) return null;
		if (url.pathname !== "/apps/return" || url.username || url.password)
			return null;
		const source = url.searchParams.get("source");
		if (
			!source ||
			!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(
				source,
			)
		)
			return null;
		// Reconstruct rather than retaining unexpected query parameters or hashes.
		return `${url.origin}/apps/return?source=${source}`;
	} catch {
		return null;
	}
}

let launchReturnUrl: string | null = null;

// Capture once on entry; session storage preserves the link across reloads and
// navigation within VERT. The caller removes the marker from the address bar.
export function rememberAppCenterReturn(): string | null {
	const url = new URL(window.location.href);
	if (!url.searchParams.has(RETURN_PARAM)) return null;
	launchReturnUrl = validateReturnUrl(url.searchParams.get(RETURN_PARAM));
	try {
		if (launchReturnUrl)
			sessionStorage.setItem(RETURN_KEY, launchReturnUrl);
		else sessionStorage.removeItem(RETURN_KEY);
	} catch {
		/* Navigation still works when storage is unavailable. */
	}
	url.searchParams.delete(RETURN_PARAM);
	return url.href;
}

export function returnToAppCenter(event: MouseEvent) {
	if (
		event.button !== 0 ||
		event.metaKey ||
		event.ctrlKey ||
		event.shiftKey ||
		event.altKey
	)
		return;
	event.preventDefault();
	let returnUrl = launchReturnUrl;
	try {
		returnUrl ??= validateReturnUrl(sessionStorage.getItem(RETURN_KEY));
	} catch {
		/* Direct visits use the app center itself. */
	}
	// Closing and focusing happen only on DreamPixel's same-origin return page.
	window.location.assign(returnUrl ?? APP_CENTER_URL);
}
