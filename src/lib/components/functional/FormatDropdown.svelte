<script lang="ts">
	import {
		animateHeight,
		duration,
		fade,
		transition,
	} from "#lib/util/animation";
	import { m } from "#lib/paraglide/messages";
	import { effects, isMobile, files } from "#lib/store/index.svelte";
	import type { Categories } from "#lib/types";
	import clsx from "clsx";
	import { ChevronDownIcon, SearchIcon } from "@lucide/svelte";
	import { onMount, tick } from "svelte";
	import { quintOut } from "svelte/easing";
	import { fly } from "svelte/transition";
	import { VertFile } from "#lib/types";
	import { log } from "#lib/util/logger.svelte";
	import FancyInput from "./FancyInput.svelte";
	import Tooltip from "../visual/Tooltip.svelte";
	import { animatedImageFormats } from "#lib/converters/ffmpeg/ffmpeg.codecs";
	import {
		isTopOverlayLayer,
		popOverlayLayer,
		pushOverlayLayer,
	} from "#lib/util/overlay";

	type Props = {
		categories: Categories;
		from?: string;
		selected?: string;
		onselect?: (option: string) => void;
		disabled?: boolean;
		dropdownSize?: "default" | "large" | "small";
		file?: VertFile;
		allowEmpty?: boolean;
		closeOnMobileSelect?: boolean;
	};

	let {
		categories,
		from,
		selected = $bindable(""),
		onselect,
		disabled,
		dropdownSize = "default",
		file,
		allowEmpty = false,
		closeOnMobileSelect = false,
	}: Props = $props();

	const id = $props.id();
	const animationFramesId = `${id}-frames`;
	const menuId = `${id}-menu`;
	let open = $state(false);
	let dropdown = $state<HTMLDivElement>();
	let trigger = $state<HTMLButtonElement>();
	let searchInput = $state<HTMLInputElement>();
	const isConversionMenu = $derived(!!file || closeOnMobileSelect);
	let formatList: HTMLDivElement | undefined = $state();
	let dropdownPosition = $state<"left" | "center" | "right">("center");
	let currentCategory = $state<string | null>(null);
	let searchQuery = $state("");
	let rootCategory = $state<string | null>(null);
	// token for this dropdown's entry on the overlay stack (null while closed)
	let overlayLayer: symbol | null = null;

	const closeDropdown = () => {
		open = false;
	};

	const handleEscape = (event: KeyboardEvent) => {
		if (
			event.key !== "Escape" ||
			!overlayLayer ||
			!isTopOverlayLayer(overlayLayer)
		)
			return;

		event.preventDefault();
		closeDropdown();
		trigger?.focus({ preventScroll: true });
	};

	// the overlay stack dismisses this dropdown when a click lands outside of it
	$effect(() => {
		if (!open) return;

		const layer = pushOverlayLayer({
			contains: (target) => !!dropdown?.contains(target),
			dismiss: closeDropdown,
		});
		overlayLayer = layer;

		return () => {
			popOverlayLayer(layer);
			if (overlayLayer === layer) overlayLayer = null;
		};
	});

	const normalize = (str: string) => str.replace(/^\./, "").toLowerCase();

	const getUnavailableReason = (format: string): string => {
		if (!file) return "";
		if (file.canConvertTo(format)) return "";
		return m["convert.dropdown.disabled.no_converter"]({
			from: file.from,
			to: format,
		});
	};

	const isUnavailable = (format: string): boolean =>
		!!getUnavailableReason(format);

	const getFormats = (cat: string) => categories[cat]?.formats ?? [];

	const detectCategory = (): string => {
		if (file?.isAnimatedImage) return "image";
		const sourceFormat = file?.archiveFormats?.[0] ?? from;
		if (sourceFormat) {
			// find category containing the input format, if any
			const match = Object.keys(categories).find((cat) =>
				categories[cat].formats.includes(sourceFormat),
			);
			if (match) return match;
		}

		// else, fall back by finding the category whose formats overlap most with the converters for this file
		// this finds the best matching category based on the formats supported by the converters
		const converters = file
			? file.findConverters()
			: files.files.flatMap((f) => f.findConverters());

		let best: string | null = null;
		let maxOverlap = 0;
		for (const cat of Object.keys(categories)) {
			const count = categories[cat].formats.filter((fmt) =>
				converters.some((c) => c.formatStrings().includes(fmt)),
			).length;
			if (count > maxOverlap) {
				maxOverlap = count;
				best = cat;
			}
		}

		return best ?? Object.keys(categories)[0];
	};

	$effect(() => {
		if (currentCategory && categories[currentCategory]) return;
		const detected = detectCategory();
		log(
			["dropdown", "init"],
			`root category: ${detected} (file: ${file?.name}, from: ${from})`,
		);
		currentCategory = detected;
		rootCategory = detected;
	});

	const availableCategories = $derived.by(() => {
		const root = rootCategory;
		return Object.keys(categories).filter(
			(cat) =>
				categories[cat].formats.length > 0 &&
				(!root ||
					cat === root ||
					categories[root]?.canConvertTo?.includes(cat)),
		);
	});

	// TODO: better hiddenFormats logic lol
	const filteredData = $derived.by(() => {
		const activeCategory =
			currentCategory && availableCategories.includes(currentCategory)
				? currentCategory
				: availableCategories[0];

		// if no query, return formats for current category
		if (!searchQuery) {
			const formats = getFormats(activeCategory ?? "");

			// if no formats & categories for some reason, fall back and show all categories/formats
			if (formats.length === 0 && availableCategories.length === 0) {
				log(
					["dropdown", "filter"],
					`no formats or available categories found for file ${file?.name}, falling back to all categories and formats`,
				);
				return {
					categories: Object.keys(categories),
					formats: categories[currentCategory ?? ""]?.formats ?? [],
					isFallback: true,
					resolvedCategory: currentCategory,
				};
			}

			return {
				categories: availableCategories,
				formats,
				isFallback: false,
				resolvedCategory: activeCategory ?? currentCategory,
			};
		}

		const query = normalize(searchQuery);

		// disabled formats stay visible (greyed out), so only match on the query
		const matches = (f: string) => normalize(f).includes(query);

		const matchingCategories = availableCategories.filter((cat) =>
			(categories[cat]?.formats ?? []).some((f) => matches(f)),
		);

		if (matchingCategories.length === 0) {
			return {
				categories: availableCategories,
				formats: [],
				isFallback: false,
				resolvedCategory: currentCategory,
			};
		}

		// stay on current category if it matches, else move to first matched category
		const resolvedCategory =
			currentCategory && matchingCategories.includes(currentCategory)
				? currentCategory
				: matchingCategories[0];

		const formats = (categories[resolvedCategory ?? ""]?.formats ?? [])
			.filter((f) => matches(f))
			.sort((a, b) => {
				// exact matches first, then original order
				const aExact = normalize(a) === query;
				const bExact = normalize(b) === query;
				if (aExact !== bExact) return aExact ? -1 : 1;
				return 0;
			});

		// show categories with matches, formats from within resolved category
		return {
			categories: matchingCategories,
			formats,
			isFallback: false,
			resolvedCategory,
		};
	});

	$effect(() => {
		if (
			filteredData.resolvedCategory &&
			filteredData.resolvedCategory !== currentCategory
		)
			currentCategory = filteredData.resolvedCategory;
	});

	$effect(() => {
		// scroll automatically when opening dropdown so you don't have to scroll to see entire dropdown lol
		if (!open || !formatList) return;
		scrollView();
	});

	$effect(() => {
		if (allowEmpty) return;

		// Fall back when the selected format cannot be produced.
		const allUnfilteredFormats = availableCategories.flatMap((cat) =>
			getFormats(cat).filter((format) => !isUnavailable(format)),
		);

		if (!allUnfilteredFormats.includes(selected)) {
			if (allUnfilteredFormats.length > 0) {
				selected = allUnfilteredFormats[0];
				onselect?.(selected);
				return;
			}
		}
	});

	const selectOption = (option: string) => {
		if (isUnavailable(option)) return;
		selected = option;
		onselect?.(option);
		if ($isMobile && closeOnMobileSelect) {
			closeDropdown();
			trigger?.focus({ preventScroll: true });
		}
	};

	const toggleAnimationFrames = (checked: boolean) => {
		if (
			!file ||
			file.isConverting ||
			file.exportsAnimationFrames(selected) === checked
		)
			return;

		file.animationOutput = checked ? "frames" : "animated";
		void file.result?.dispose();
		file.result = null;
		files.preloadConverters(file);
	};

	const selectCategory = (category: string) => {
		if (!categories[category]) return;
		currentCategory = category;
	};

	const handleSearch = (event: Event) => {
		searchQuery = (event.target as HTMLInputElement).value;
	};

	const onEnter = (event: KeyboardEvent) => {
		if (event.key !== "Enter") return;
		event.preventDefault();
		if (filteredData.formats.length > 0)
			selectOption(filteredData.formats[0]);
	};

	const scrollView = () => {
		if (!formatList) return;
		const selectedOption = formatList.querySelector(
			"[data-selected='true']",
		) as HTMLButtonElement | null;
		if (!selectedOption) return;

		const listRect = formatList.getBoundingClientRect();
		const optionRect = selectedOption.getBoundingClientRect();
		if (
			optionRect.top >= listRect.top &&
			optionRect.bottom <= listRect.bottom
		)
			return;

		if (optionRect.top < listRect.top)
			formatList.scrollTop -= listRect.top - optionRect.top;
		else formatList.scrollTop += optionRect.bottom - listRect.bottom;
	};

	// keep the menu within the viewport
	const updateDropdownPosition = () => {
		if (!dropdown) return;

		const rect = dropdown.getBoundingClientRect();
		const viewportWidth = window.innerWidth;

		let dropdownWidth: number;
		if (dropdownSize === "large") dropdownWidth = rect.width * 3.2;
		else if (dropdownSize === "default") dropdownWidth = rect.width * 2.5;
		else dropdownWidth = rect.width * 1.5;

		const centerX = rect.left + rect.width / 2;
		const leftEdge = centerX - dropdownWidth / 2;
		const rightEdge = centerX + dropdownWidth / 2;

		if (leftEdge < 0) dropdownPosition = "left";
		else if (rightEdge > viewportWidth) dropdownPosition = "right";
		else dropdownPosition = "center";
	};

	const clickDropdown = async () => {
		if (open) {
			closeDropdown();
			return;
		}
		open = true;
		if ($isMobile) return;

		updateDropdownPosition();

		await tick();

		searchInput?.focus();
		searchInput?.select();
		scrollView();
	};

	const extract = async () => {
		// extract all files in zip, then add all extracted files to files store
		if (!file) return;
		const { extractZip } = await import("#lib/util/file");
		const extractedFiles = await extractZip(file.file);

		if (!Array.isArray(extractedFiles) || extractedFiles.length === 0)
			return;

		const newFiles = extractedFiles
			.map(({ filename, data }) => {
				try {
					const f = new File([new Uint8Array(data)], filename, {
						type: "application/octet-stream",
					});
					const ext = filename.split(".").pop() ?? "";
					return new VertFile(f, ext);
				} catch {
					return null;
				}
			})
			.filter(Boolean);

		await files.remove(file);
		newFiles.forEach((f) => files.add(f));
	};

	onMount(() => {
		const handleResize = () => {
			// only recalculate the position; re-toggling would push this dropdown back
			// on top of the overlay stack (stealing priority from a modal above it)
			if (open) updateDropdownPosition();
		};

		window.addEventListener("resize", handleResize);
		return () => {
			window.removeEventListener("resize", handleResize);
		};
	});
</script>

<svelte:window onkeydown={handleEscape} />

<div
	class="relative w-full min-w-fit text-center text-xl font-medium"
	bind:this={dropdown}
>
	<button
		bind:this={trigger}
		class={clsx(
			"relative flex w-full items-center justify-center overflow-hidden rounded-full bg-button px-3 py-3.5 font-display text-accent max-md:min-h-11 max-md:py-2 max-md:text-base enabled:hover:bg-panel-highlight disabled:text-disabled aria-expanded:bg-panel-highlight",
			disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
		)}
		onclick={() => clickDropdown()}
		aria-expanded={open}
		aria-controls={open ? menuId : undefined}
		{disabled}
	>
		<!-- <p>{selected}</p> -->
		<div
			class="grid max-h-[2.5rem] w-fit flex-grow-0 grid-cols-1 grid-rows-1 overflow-hidden"
		>
			{#key selected}
				<p
					in:fade={{
						duration,
						easing: quintOut,
					}}
					out:fade={{
						duration,
						easing: quintOut,
					}}
					class="col-start-1 row-start-1 max-w-[4rem] truncate text-center font-body font-medium"
				>
					{selected ||
						(allowEmpty
							? m["convert.dropdown.select_format"]()
							: m["convert.panel.na"]())}
				</p>
			{/key}
			{#if currentCategory}
				{#each getFormats(currentCategory) as option (option)}
					<p
						class="pointer-events-none invisible col-start-1 row-start-1 max-w-[2.5rem] truncate"
					>
						{option}
					</p>
				{/each}
			{/if}
		</div>
		<ChevronDownIcon
			class="ml-3 mt-0.5 h-4 w-4 flex-shrink-0"
			style="transform: rotate({open
				? 180
				: 0}deg); transition: transform {duration}ms {transition};"
		/>
	</button>
	{#if open && $isMobile}
		<div
			id={menuId}
			transition:fly={{
				y: "100%",
				opacity: 1,
				duration:
					$effects &&
					!window.matchMedia("(prefers-reduced-motion: reduce)").matches
						? 250
						: 0,
				easing: quintOut,
			}}
			class="format-picker-sheet fixed inset-x-0 bottom-0 z-[200] max-h-dvh w-full overflow-y-auto overscroll-contain rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)] text-foreground shadow-[0_-4px_24px_rgb(0_0_0_/_0.14)]"
		>
			{@render menuContent()}
		</div>
	{:else if open}
		<div
			id={menuId}
			transition:fade={{
				duration,
				easing: quintOut,
			}}
			class={clsx(
				"absolute top-full z-50 mt-2 min-w-full overflow-hidden rounded-2xl border border-[--border-accent-subtle] bg-panel",
				{
					"w-[320%]": dropdownSize === "large",
					"w-[250%]": dropdownSize === "default",
					"w-[150%]": dropdownSize === "small",
					"left-1/2 -translate-x-1/2":
						dropdownPosition === "center",
					"left-0": dropdownPosition === "left",
					"right-0": dropdownPosition === "right",
				},
			)}
		>
			{@render menuContent()}
		</div>
	{/if}
</div>

{#snippet menuContent()}
	<div class:conversion-format-menu={isConversionMenu}>
		<!-- search box -->
		<div class="w-full p-3">
			<div class="relative">
				<input
					type="text"
					bind:this={searchInput}
					aria-label={m["convert.dropdown.placeholder"]()}
					placeholder={m["convert.dropdown.placeholder"]()}
					class={clsx(
						"format-search w-full flex-grow rounded-lg bg-panel !pl-11 text-foreground",
						searchQuery ? "!pr-24" : "!pr-3",
						filteredData.isFallback &&
							"cursor-not-allowed opacity-50",
					)}
					bind:value={searchQuery}
					oninput={handleSearch}
					onkeydown={onEnter}
					autocomplete="off"
					disabled={filteredData.isFallback}
				/>
				<span
					class={clsx(
						"search-detail pointer-events-none absolute left-4 top-1/2 flex -translate-y-1/2 items-center",
						filteredData.isFallback && "opacity-50",
					)}
				>
					<SearchIcon class="h-4 w-4" />
				</span>
				{#if searchQuery}
					<span
						class="search-detail pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted"
						style="font-size: 0.7rem;"
					>
						{m["convert.dropdown.result_count"]({
							count: filteredData.formats.length,
						})}
					</span>
				{/if}
			</div>
		</div>
		<!-- fallback message -->
		{#if filteredData.isFallback}
			<div class="pb-4 text-center text-base text-muted">
				{m["convert.dropdown.fallback"]()}
			</div>
		{/if}
		{#if filteredData.categories.length > 1}
			<!-- available categories -->
			<div class="format-categories flex items-center justify-between">
				{#each filteredData.categories as category (category)}
					<button
						class={clsx(
							"hover:text-muted/20 flex-grow border-b-2 pb-2 text-lg capitalize",
							currentCategory === category
								? "border-b-accent text-accent"
								: "border-b-separator text-muted",
						)}
						aria-pressed={currentCategory === category}
						onclick={() => selectCategory(category)}
					>
						<!-- eslint-disable-next-line @typescript-eslint/no-explicit-any -->
						{(m as any)[`convert.dropdown.${category}`]?.()}
					</button>
				{/each}
			</div>
		{/if}
		<!-- available formats -->
		<div use:animateHeight>
			{#key currentCategory}
				<div
					class="format-results grid max-h-80 grid-cols-3 gap-2 overflow-y-auto p-2"
					in:fade={{
						duration: duration,
						easing: quintOut,
					}}
					out:fade={{
						duration: duration,
						easing: quintOut,
					}}
					bind:this={formatList}
				>
					{#if filteredData.formats.length > 0}
						{#each filteredData.formats as format (format)}
							{@const unavailableReason =
								getUnavailableReason(format)}
							{#if unavailableReason}
								<Tooltip text={unavailableReason}>
									<button
										data-selected={format === selected}
										aria-disabled="true"
									class="w-full cursor-not-allowed rounded-xl p-2 text-center text-disabled opacity-45"
										tabindex="0"
										onclick={(e) => e.preventDefault()}
										onkeydown={(e) => e.preventDefault()}
									>
										{format}
									</button>
								</Tooltip>
							{:else}
								<button
									data-selected={format === selected}
									class={clsx(
										"w-full rounded-xl p-2 text-center",
										format === selected
											? "bg-panel-highlight text-accent"
											: format === from
										? "bg-button text-accent"
												: "hover:bg-button",
									)}
									onclick={() => selectOption(format)}
								>
									{format}
								</button>
							{/if}
						{/each}
					{:else}
						<div class="col-span-3 p-4 text-center text-muted">
							{searchQuery
								? m["convert.dropdown.no_results"]()
								: m["convert.dropdown.no_formats"]()}
						</div>
					{/if}
				</div>
			{/key}
		</div>
		<!-- format options -->
		{#if file?.canExportAnimationFrames(selected)}
			<div
				class="format-options flex items-center gap-2 border-t border-separator p-2"
			>
				<FancyInput
					type="checkbox"
					checked={file.exportsAnimationFrames(selected)}
					id={animationFramesId}
					disabled={file.isConverting ||
						!animatedImageFormats.includes(normalize(selected))}
					onchange={(event: Event) =>
						toggleAnimationFrames(
							(event.currentTarget as HTMLInputElement).checked,
						)}
				/>
				<label for={animationFramesId} class="text-sm">
					{m["convert.image_sequence.individual_frames"]()}
				</label>
			</div>
		{/if}
		{#if file?.isZip()}
			<div
				class="format-options flex flex-col gap-2 border-t border-separator p-2 text-base"
			>
				<button
				class="w-full rounded-lg bg-accent p-2 text-center text-on-accent"
					onclick={() => extract()}
				>
					{m["convert.archive_file.extract"]()}
				</button>
			</div>
		{/if}
	</div>
{/snippet}

<style>
	.conversion-format-menu .format-search {
		border: 1px solid var(--border-accent-control);
		color: var(--fg-accent);
	}

	.conversion-format-menu .format-search:focus {
		border-color: var(--focus-ring);
		outline: none;
	}

	.conversion-format-menu .search-detail {
		color: var(--fg-accent);
	}

	.conversion-format-menu .format-categories button,
	.conversion-format-menu .format-options {
		border-color: var(--border-accent-subtle);
	}

	.conversion-format-menu .format-categories button {
		border-bottom-width: 1px;
	}

	.conversion-format-menu .format-categories button[aria-pressed="true"] {
		border-color: var(--focus-ring);
	}

	.conversion-format-menu .format-results {
		scrollbar-color: var(--border-accent-control) var(--bg-button);
	}
</style>
