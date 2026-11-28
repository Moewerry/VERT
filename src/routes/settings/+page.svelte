<script lang="ts">
	import { browser } from "$app/env";
	import { error, log } from "#lib/util/logger.svelte";
	import * as Settings from "#lib/sections/settings/index.svelte";
	import { m } from "#lib/paraglide/messages";
	import { ToastManager } from "#lib/util/toast.svelte";
	import { readSettings } from "#lib/util/settings";

	let settings = $state(Settings.Settings.instance.settings);

	let isInitial = $state(true);

	const readSavedSettings = () => {
		const parsed = readSettings<typeof settings>();
		return Object.keys(parsed).length ? parsed : null;
	};

	$effect(() => {
		if (!browser) return;
		if (isInitial) {
			isInitial = false;
			return;
		}

		const parsedSettings = readSavedSettings();
		if (
			parsedSettings &&
			JSON.stringify(parsedSettings) === JSON.stringify(settings)
		)
			return;

		try {
			Settings.Settings.instance.settings = settings;
			Settings.Settings.instance.save();
			log(["settings"], "saving settings");
		} catch (e) {
			error(["settings", "error"], `failed to save settings: ${e}`);
			ToastManager.add({
				type: "error",
				message: m["settings.errors.save_failed"](),
			});
		}
	});
</script>

<div class="flex h-full flex-col items-center">
	<h1 class="sr-only">{m["settings.title"]()}</h1>

	<div
		class="flex w-full max-w-[1280px] flex-col gap-4 p-4 md:flex-row md:px-4 md:py-0"
	>
		<div class="flex flex-1 flex-col gap-4">
			<Settings.Conversion bind:settings />
		</div>

		<div class="flex flex-1 flex-col gap-4">
			<Settings.Privacy bind:settings />
		</div>
	</div>
</div>
