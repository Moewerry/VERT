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
	// Preserve tabs with existing browsing history, such as search results.
	if (window.history.length > 1) {
		window.location.assign(APP_CENTER_URL);
		return;
	}

	// Browsers decide whether a standalone app tab may be closed.
	window.close();
	window.setTimeout(() => {
		if (!window.closed) window.location.replace(APP_CENTER_URL);
	}, 150);
}
