<script lang="ts">
	import {
		effects,
		files,
		isMobile,
		type ClearFileStatus,
	} from "#lib/store/index.svelte";
	import {
		FolderArchiveIcon,
		LoaderCircleIcon,
		RefreshCwIcon,
		TrashIcon,
		ChevronDownIcon,
		SquareIcon,
	} from "@lucide/svelte";
	import Panel from "../visual/Panel.svelte";
	import Dropdown from "./Dropdown.svelte";
	import ProgressBar from "../visual/ProgressBar.svelte";
	import FormatDropdown from "./FormatDropdown.svelte";
	import { categories } from "#lib/converters";
	import type { Categories } from "#lib/types";
	import { m } from "#lib/paraglide/messages";
	import { clsx } from "clsx";
	import { error } from "#lib/util/logger.svelte";
	import { formatError } from "#lib/util/error";
	import { ToastManager } from "#lib/util/toast.svelte";

	const converting = $derived(
		files.queueRunning || files.files.some((file) => file.processing),
	);
	const downloadLabel = $derived(
		files.downloadingAll
			? m["convert.status.preparing_archive"]()
			: m["convert.panel.download_all"](),
	);
	const length = $derived(files.files.length);
	const progress = $derived(files.files.filter((f) => f.result).length);
	const manyFiles = $derived(files.files.length > 50);
	const compactActions = $derived(manyFiles && !$isMobile);
	const batchCategories = $derived.by(() => {
		const shared: Categories = {};
		const inputs = files.files;
		if (inputs.length === 0 || inputs.some((file) => file.isLarge()))
			return shared;

		for (const [category, { formats }] of Object.entries(categories)) {
			const compatible = formats.filter((format) =>
				inputs.every((file) => file.canConvertTo(format)),
			);
			if (compatible.length > 0)
				shared[category] = { formats: compatible };
		}
		return shared;
	});
	const batchFormat = $derived.by(() => {
		const target = files.files[0]?.to;
		if (!target || files.files.some((file) => file.to !== target))
			return "";

		return Object.values(batchCategories).some(({ formats }) =>
			formats.includes(target),
		)
			? target
			: "";
	});

	async function clearFiles(status: ClearFileStatus) {
		try {
			await files.clear(status);
		} catch (err) {
			error(
				["files"],
				`error clearing ${status} files: ${formatError(err)}`,
			);
			ToastManager.add({
				type: "error",
				message: m["convert.panel.clear.error"](),
			});
		}
	}

	const clearMenuItems = $derived([
		{
			label: m["convert.panel.clear.completed"](),
			disabled: !files.results,
			onSelect: () => void clearFiles("completed"),
		},
		{
			label: m["convert.panel.clear.failed"](),
			disabled: !files.canClear("failed"),
			onSelect: () => void clearFiles("failed"),
		},
		{
			label: m["convert.panel.clear.unprocessable"](),
			disabled: !files.canClear("unprocessable"),
			onSelect: () => void clearFiles("unprocessable"),
		},
		{
			label: m["convert.panel.clear.all"](),
			onSelect: () => void clearFiles("all"),
		},
	]);
</script>

<Panel class="inset-frame flex flex-col gap-4">
	<div
		class="flex h-auto w-full flex-col items-center justify-between gap-4 md:flex-row"
	>
		<div
			class="grid w-full grid-cols-2 items-center gap-2 md:flex md:w-auto md:gap-2.5"
		>
			<button
				onclick={() =>
					converting ? files.stopConversions() : files.convertAll()}
				aria-label={converting
					? m["convert.panel.stop"]()
					: m["convert.panel.convert_all"]()}
				title={converting
					? m["convert.panel.stop"]()
					: m["convert.panel.convert_all"]()}
				class={clsx(
					"btn highlight col-span-2 gap-2 text-sm md:gap-3 md:text-base",
					!$effects && "!scale-100",
					compactActions ? "p-4" : "md:max-w-[15.5rem]",
				)}
				disabled={files.stopping || (!converting && !files.allReady)}
			>
				{#if converting}
					<SquareIcon
						class="h-[18px] w-[18px] shrink-0 md:h-6 md:w-6"
					/>
				{:else}
					<RefreshCwIcon
						class="h-[18px] w-[18px] shrink-0 md:h-6 md:w-6"
					/>
				{/if}
				{#if !compactActions}
					<p>
						{files.stopping
							? m["convert.panel.stopping"]()
							: converting
								? m["convert.panel.stop"]()
								: m["convert.panel.convert_all"]()}
					</p>
				{/if}
			</button>
			<button
				class={clsx(
					"btn gap-1.5 text-sm max-md:px-2 md:gap-3 md:text-base",
					!$effects && "!scale-100",
					compactActions ? "p-4" : "md:max-w-[15.5rem]",
				)}
				disabled={converting ||
					files.stopping ||
					!files.results ||
					files.downloadingAll}
				aria-label={downloadLabel}
				aria-busy={files.downloadingAll}
				title={downloadLabel}
				onclick={() => files.downloadAll()}
			>
				{#if files.downloadingAll}
					<LoaderCircleIcon
						class="size-[18px] shrink-0 motion-safe:animate-spin md:size-6"
					/>
				{:else}
					<FolderArchiveIcon class="size-[18px] shrink-0 md:size-6" />
				{/if}
				{#if !compactActions}
					<p>{downloadLabel}</p>
				{/if}
			</button>
			<Dropdown
				menuItems={clearMenuItems}
				ariaLabel={m["convert.panel.clear.files"]()}
				disabled={files.files.length === 0}
				buttonClass={clsx(
					"btn w-full gap-1.5 px-2 text-sm md:w-auto md:gap-3 md:p-4 md:text-base",
					!$effects && "!scale-100",
				)}
			>
				{#snippet trigger()}
					<TrashIcon
						class="h-[18px] w-[18px] shrink-0 md:h-6 md:w-6"
					/>
					<p>{m["convert.panel.clear.text"]()}</p>
					<ChevronDownIcon
						class="h-3.5 w-3.5 shrink-0 md:h-4 md:w-4"
					/>
				{/snippet}
			</Dropdown>
		</div>
		<div class="flex h-0.5 w-full bg-separator md:hidden"></div>
		{#if manyFiles}
			<div class="flex w-full max-w-64 items-center gap-4 p-2">
				<div
					class="-mt-0.5 flex-shrink-0 text-sm font-normal text-muted"
				>
					{progress}/{length}
				</div>
				<div class="flex-grow">
					<ProgressBar min={0} max={length} {progress} />
				</div>
			</div>
			<div class="flex h-0.5 w-full bg-separator md:hidden"></div>
		{/if}
		<div class="flex w-fit items-center gap-2">
			<p
				class="w-fit whitespace-normal px-2 text-center text-base md:px-0 md:text-right md:text-xl"
			>
				{m["convert.panel.set_all_to"]()}
			</p>
			<div class="w-[122px]">
				{#if Object.keys(batchCategories).length > 0}
					<FormatDropdown
						allowEmpty
						closeOnMobileSelect
						selected={batchFormat}
						onselect={(r) =>
							files.files.forEach((f) => {
								f.to = r;
								f.result = null;
								files.preloadConverters(f);
							})}
						categories={batchCategories}
						dropdownSize="large"
					/>
				{:else}
					<Dropdown options={[m["convert.panel.na"]()]} disabled />
				{/if}
			</div>
		</div>
	</div></Panel
>
