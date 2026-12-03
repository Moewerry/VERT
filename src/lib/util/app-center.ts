export const APP_CENTER_URL = "https://example.com/apps";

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
	let fromAppCenter = false;
	try {
		fromAppCenter =
			new URL(document.referrer).origin ===
			new URL(APP_CENTER_URL).origin;
	} catch {
		// Direct visits and links that hide their referrer must keep their tab.
	}

	if (!fromAppCenter || window.history.length > 1) {
		window.location.assign(APP_CENTER_URL);
		return;
	}

	// Browsers decide whether a standalone app tab may be closed.
	window.close();
	window.setTimeout(() => {
		if (!window.closed) window.location.replace(APP_CENTER_URL);
	}, 150);
}
