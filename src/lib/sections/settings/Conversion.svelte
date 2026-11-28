<script lang="ts">
	import Panel from "#lib/components/visual/Panel.svelte";
	import { RefreshCwIcon } from "@lucide/svelte";
	import type { ISettings } from "./index.svelte";
	import { m } from "#lib/paraglide/messages";
	import FancyInput from "#lib/components/functional/FancyInput.svelte";

	const { settings = $bindable() }: { settings: ISettings } = $props();
	const id = $props.id();
	const filenameTokens = [
		["%name%", "settings.conversion.filename.original_name"],
		["%extension%", "settings.conversion.filename.original_extension"],
		["%date%", "settings.conversion.filename.date"],
		["%time%", "settings.conversion.filename.time"],
		["%datetime%", "settings.conversion.filename.datetime"],
		["%unix%", "settings.conversion.filename.unix"],
	] as const;
</script>

<Panel class="flex flex-col gap-8 border border-[--border-accent-subtle] p-6">
	<div class="conversion-settings flex flex-col gap-4">
		<h2 class="text-2xl font-bold">
			<RefreshCwIcon
				size="40"
				class="-mt-1 mr-2 inline-block rounded-full bg-accent p-2 text-on-accent"
			/>
			{m["settings.conversion.title"]()}
		</h2>
		<div class="flex flex-col gap-4">
			<div class="flex flex-col gap-4">
				<div class="flex flex-col gap-2">
					<label for={`${id}-filename`} class="text-base font-bold">
						{m["settings.conversion.filename.format"]()}
					</label>
					<p
						id={`${id}-filename-description`}
						class="text-sm text-muted"
					>
						{m["settings.conversion.filename.description"]()}
					</p>
				</div>
				<FancyInput
					id={`${id}-filename`}
					aria-describedby={`${id}-filename-description`}
					placeholder={m[
						"settings.conversion.filename.placeholder"
					]()}
					bind:value={settings.filenameFormat}
					type="text"
				/>
				<dl
					class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-x-3 gap-y-2 text-sm text-muted"
				>
					{#each filenameTokens as [token, label] (token)}
						<div
							class="grid grid-cols-[7rem_1fr] items-baseline gap-x-2 whitespace-nowrap"
						>
							<dt>
								<code class="rounded bg-button px-1.5 py-0.5 text-accent"
									>{token}</code
								>
							</dt>
							<dd>{m[label]()}</dd>
						</div>
					{/each}
				</dl>
			</div>
			<hr />
			<div class="flex flex-col gap-4">
				<div class="flex flex-col gap-2">
					<h3 class="font-body text-base font-bold">
						{m["settings.conversion.quality.label"]()}
					</h3>
					<p class="text-sm font-normal text-muted">
						{m["settings.conversion.quality.description"]()}
					</p>
				</div>
				<div class="flex items-center justify-between gap-3">
					<label
						for={`${id}-image-quality`}
						class="text-sm font-bold"
					>
						{m["settings.conversion.quality.images"]()}
					</label>
					<FancyInput
						id={`${id}-image-quality`}
						class="w-32"
						bind:value={settings.magickQuality}
						type="number"
						min={1}
						max={100}
						placeholder="100"
						extension="%"
					/>
				</div>
			</div>
		</div>
	</div>
</Panel>

<style>
	.conversion-settings :global(input) {
		border-color: var(--border-accent-subtle);
	}
</style>
