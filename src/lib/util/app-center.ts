export const APP_CENTER_URL = "https://github.com/Moewerry/VERT";

// Remove legacy launch parameters without accepting a custom return destination.
export function rememberAppCenterReturn(): string | null {
	const url = new URL(window.location.href);
	if (!url.searchParams.has("app_center_return")) return null;
	url.searchParams.delete("app_center_return");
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
	window.location.assign(APP_CENTER_URL);
}
