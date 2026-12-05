import { readSettings } from "#lib/util/settings";

export { default as Conversion } from "./Conversion.svelte";
export { default as Privacy } from "./Privacy.svelte";

// TODO: clean up settings & button code (componetize)

export interface ISettings {
	filenameFormat: string;
	magickQuality: number; // images
}

export class Settings {
	public static instance = new Settings();

	public settings: ISettings = $state({
		filenameFormat: "VERT_%name%",
		magickQuality: 90,
	});

	public save() {
		localStorage.setItem("settings", JSON.stringify(this.settings));
	}

	public load() {
		try {
			const saved = readSettings<ISettings>();
			const current = this.settings;
			Object.assign(current, {
				filenameFormat: saved.filenameFormat ?? current.filenameFormat,
				magickQuality: saved.magickQuality ?? current.magickQuality,
			} satisfies ISettings);
		} catch {
			// Storage can be unavailable. Keep the current settings.
		}
	}
}
