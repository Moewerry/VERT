import { m } from "#lib/paraglide/messages";
import { RefreshCwIcon, SettingsIcon, UploadIcon } from "@lucide/svelte";

export const navigationItems = [
	{
		name: m["navbar.upload"],
		url: "/",
		activeMatch: (pathname: string) => pathname === "/",
		icon: UploadIcon,
	},
	{
		name: m["navbar.convert"],
		url: "/convert",
		activeMatch: (pathname: string) =>
			pathname === "/convert/" || pathname === "/convert",
		icon: RefreshCwIcon,
	},
	{
		name: m["navbar.settings"],
		url: "/settings",
		activeMatch: (pathname: string) => pathname.startsWith("/settings"),
		icon: SettingsIcon,
	},
] as const;
