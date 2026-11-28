import { deLocalizeUrl, setLocale } from "#lib/paraglide/runtime";
import type { Reroute } from "@sveltejs/kit/hooks";

setLocale("zh-Hans", { reload: false });

export const reroute: Reroute = (request) => {
	return deLocalizeUrl(request.url).pathname;
};
