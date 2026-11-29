<script lang="ts">
	import ConversionPanel from "#lib/components/functional/ConversionPanel.svelte";
	import FormatDropdown from "#lib/components/functional/FormatDropdown.svelte";
	import Uploader from "#lib/components/functional/Uploader.svelte";
	import Panel from "#lib/components/visual/Panel.svelte";
	import ProgressBar from "#lib/components/visual/ProgressBar.svelte";
	import Tooltip from "#lib/components/visual/Tooltip.svelte";
	import { fileTypeAppearance } from "#lib/components/visual/file-type-appearance";
	import {
		categories,
		categoryByConverter,
		type ConverterCategory,
	} from "#lib/converters";
	import { effects, files, gradientColor } from "#lib/store/index.svelte";
	import { VertFile } from "#lib/types";
	import {
		DownloadIcon,
		FileMusicIcon,
		LoaderCircleIcon,
		RotateCwIcon,
		XIcon,
	} from "@lucide/svelte";
	import { m } from "#lib/paraglide/messages";
	import { MAX_ARRAY_BUFFER_SIZE } from "#lib/store/index.svelte";
	import { GB } from "#lib/util/consts";
	import clsx from "clsx";

	const getFileType = (
		file: VertFile,
		converterName?: string,
	): ConverterCategory => {
		if (file.isZip()) return "archive";
		if (file.isAnimatedImage) return "image";
		return (
			categoryByConverter[
				converterName ?? file.converters[0]?.name ?? ""
			] ?? "unknown"
		);
	};

	const getCurrentConverter = (file: VertFile) => {
		const converterName = file.conversionSettings.converter;
		const availableConverters = file.isZip()
			? file.converters
			: file.to
				? file.findConverters([file.from, file.to])
				: file.findConverters();

		if (converterName) {
			const selectedConverter = availableConverters.find(
				(c) => c.name === converterName,
			);
			if (selectedConverter) return selectedConverter;
		}

		// prefer a usable (loaded) converter over one that still has to initialize
		const readyConverter = availableConverters.find(
			(c) => c.status === "ready" || c.status === "partially-ready",
		);
		return (
			readyConverter ??
			availableConverters[0] ??
			file.findConverters(
				file.to ? [file.from, file.to] : [file.from],
				true,
			)[0]
		);
	};

	const handleSelect = (file: VertFile) => {
		file.result = null;
		files.preloadConverters(file);
	};

	$effect(() => {
		const fileTypes = files.files.map((file) =>
			getFileType(file, getCurrentConverter(file)?.name),
		);
		const [firstType] = fileTypes;
		gradientColor.set(
			firstType &&
				firstType !== "unknown" &&
				fileTypes.every((type) => type === firstType)
				? fileTypeAppearance[firstType].accent
				: "",
		);
	});
</script>

{#snippet fileItem(file: VertFile)}
	{@const currentConverter = getCurrentConverter(file)}
	{@const fileType = getFileType(file, currentConverter?.name)}
	{@const { icon: Icon, accent } = fileTypeAppearance[fileType]}
	{@const PreviewIcon = fileType === "audio" ? FileMusicIcon : Icon}
	{@const formatInfo = currentConverter?.supportedFormats.find(
		(format) => format.name === file.from,
	)}
	{@const isLarge = file.isLarge()}
	{@const showPreparationError =
		!file.result &&
		currentConverter?.status === "error" &&
		!isLarge &&
		formatInfo?.fromSupported !== false}
	{@const preparing =
		!file.result &&
		(currentConverter?.status === "downloading" ||
			currentConverter?.status === "initializing")}
	{@const showPreparation = preparing && currentConverter?.needsDownload}
	{@const cardStatus = file.downloading
		? m["convert.status.preparing_download"]()
		: ""}
	{#snippet removeFile()}
		<button
			class="flex size-8 flex-shrink-0 items-center justify-center rounded-full hover:bg-panel-alt"
			aria-label={m["convert.tooltips.remove_file"]()}
			title={m["convert.tooltips.remove_file"]()}
			onclick={() => files.remove(file)}
		>
			<XIcon size="24" class="text-muted" />
		</button>
	{/snippet}
	<Panel
		class="file-conversion-card inset-frame flex min-w-0 flex-col gap-4 p-5"
		--file-type-accent={accent}
	>
		{#if currentConverter && (showPreparation || showPreparationError)}
			<div
				class="absolute inset-0 flex items-center justify-center rounded-[inherit] bg-white px-4 text-center text-sm font-medium"
			>
				{#if showPreparation}
					<div
						class="flex flex-col items-center gap-2.5"
						role="status"
					>
						<LoaderCircleIcon
							class="size-5 shrink-0 text-accent motion-safe:animate-spin"
							aria-hidden="true"
						/>
						{currentConverter.status === "downloading"
							? m["convert.status.downloading_conversion_files"]()
							: m["convert.status.preparing_conversion"]()}
					</div>
				{:else}
					<div class="flex flex-col items-center gap-5">
						<p class="text-stone-600" role="alert">
							{currentConverter.loadFailure === "download-timeout"
								? m[
										"convert.errors.preparation_download_timeout"
									]()
								: currentConverter.loadFailure === "download"
									? m[
											"convert.errors.preparation_download_failed"
										]()
									: m["convert.errors.preparation_failed"]()}
						</p>
						<button
							class="btn !h-9 gap-1.5 border border-[--border-accent-subtle] !px-3.5 text-sm"
							onclick={() => currentConverter.init()}
						>
							<RotateCwIcon class="size-3.5" aria-hidden="true" />
							{m["convert.status.retry_preparation"]()}
						</button>
					</div>
				{/if}
			</div>
			<div class="absolute right-5 top-5">
				{@render removeFile()}
			</div>
		{:else}
			<div class="flex h-8 w-full flex-shrink-0 items-center gap-2">
				<Tooltip
					text={fileType === "unknown"
						? m["convert.tooltips.unknown_file"]()
						: fileType === "archive"
							? m["convert.tooltips.archive_file"]()
							: fileType === "doc"
								? m["convert.tooltips.document_file"]()
								: fileType === "audio"
									? m["convert.tooltips.audio_file"]()
									: m["convert.tooltips.image_file"]()}
					position="bottom"
				>
					<span class="flex size-8 items-center justify-center">
						<Icon size="18" />
					</span>
				</Tooltip>
				<div class="flex-grow overflow-hidden">
					{#if file.processing}
						<ProgressBar
							min={0}
							max={100}
							progress={currentConverter?.reportsProgress ||
							file.isZip()
								? file.progress
								: null}
						/>
					{:else}
						<h2
							class="overflow-hidden text-ellipsis whitespace-nowrap font-body text-xl"
							title={`${file.name} (${file.id})`}
						>
							{file.name}
						</h2>
					{/if}
				</div>
				{#if preparing}
					<span
						class="flex size-8 shrink-0 items-center justify-center"
						role="status"
						aria-label={m["convert.status.preparing_conversion"]()}
						title={m["convert.status.preparing_conversion"]()}
					>
						<LoaderCircleIcon
							class="size-5 text-accent motion-safe:animate-spin"
							aria-hidden="true"
						/>
					</span>
				{/if}
				{@render removeFile()}
			</div>
			{#if !currentConverter}
				<div
					class="flex h-full flex-col justify-center text-center text-failure"
				>
					<p class="font-body font-bold">
						{m["convert.errors.cant_convert"]()}
					</p>
					<p class="font-normal">
						{m["convert.errors.unsupported_format"]()}
					</p>
				</div>
			{:else}
				{#if formatInfo && !formatInfo.fromSupported}
					<div
						class="flex h-full flex-col justify-center text-center text-failure"
					>
						<p class="font-body font-bold">
							{m["convert.errors.cant_convert"]()}
						</p>
						<p class="font-normal">
							{m["convert.errors.format_output_only"]()}
						</p>
					</div>
				{:else if isLarge}
					<div
						class="flex h-full flex-col justify-center text-center text-failure"
					>
						<p class="font-body font-bold">
							{m["convert.errors.cant_convert"]()}
						</p>
						<p class="font-normal">
							{m["workers.errors.file_too_large"]({
								limit: (MAX_ARRAY_BUFFER_SIZE / GB).toFixed(2),
							})}
						</p>
					</div>
				{:else}
					<div class="flex flex-row justify-between">
						<div
							class="relative flex h-[152px] w-full gap-4 overflow-hidden"
						>
							<div
								class="h-full w-1/2 overflow-hidden rounded-xl"
							>
								{#if fileType === "image" && file.blobUrl}
									<img
										class="h-full w-full object-cover"
										src={file.blobUrl}
										alt={`${file.name} (${file.id})`}
									/>
								{:else}
									<div
										class="file-preview flex h-full w-full items-center justify-center"
									>
										<PreviewIcon size="56" />
									</div>
								{/if}
							</div>
						</div>
						<div
							class="absolute right-0 top-16 mr-4 flex aspect-square h-[calc(100%-83px)] w-[calc(50%-38px)] items-center justify-center pb-1 pl-2 pr-4"
						>
							<div
								class="flex h-fit w-[122px] flex-col items-center justify-center gap-2"
							>
								<FormatDropdown
									{categories}
									from={file.from}
									bind:selected={file.to}
									onselect={() => handleSelect(file)}
									{file}
								/>
								<div
									class="flex w-full items-center justify-between"
								>
									<Tooltip
										text={m[
											"convert.tooltips.convert_file"
										]()}
										position="bottom"
										light
									>
										<button
											class={clsx(
												"btn w-11 bg-[--file-type-accent] p-0 text-on-accent md:w-14",
												!$effects && "!scale-100",
											)}
											aria-label={m[
												"convert.tooltips.convert_file"
											]()}
											disabled={preparing ||
												!files.isReady(file)}
											onclick={() => file.convert()}
										>
											<RotateCwIcon
												class="size-5 md:size-6"
											/>
										</button>
									</Tooltip>
									<Tooltip
										text={m[
											"convert.tooltips.download_file"
										]()}
										position="bottom"
									>
										<button
											class={clsx(
												"btn w-11 p-0 md:w-14",
												!$effects && "!scale-100",
											)}
											onclick={file.download}
											disabled={!file.result ||
												file.downloading}
											aria-label={file.downloading
												? m[
														"convert.status.preparing_download"
													]()
												: m[
														"convert.tooltips.download_file"
													]()}
											aria-busy={file.downloading}
										>
											{#if file.downloading}
												<LoaderCircleIcon
													class="size-5 motion-safe:animate-spin md:size-6"
												/>
											{:else}
												<DownloadIcon
													class="size-5 md:size-6"
												/>
											{/if}
										</button>
									</Tooltip>
								</div>
								<p
									role="status"
									class="text-center text-xs text-muted"
									class:sr-only={!cardStatus}
								>
									{cardStatus}
								</p>
							</div>
						</div>
					</div>
				{/if}
			{/if}
		{/if}
	</Panel>
{/snippet}

<div class="-mt-4 flex flex-col items-center justify-center gap-6 px-4 md:p-0">
	<div class="w-full max-w-[778px]">
		<ConversionPanel />
	</div>

	<div
		class="conversion-items grid w-full max-w-[778px] auto-rows-[240px] grid-cols-1 gap-4 md:grid-cols-2 md:p-0"
	>
		{#each files.files as file, i (file.id)}
			{#if files.files.length >= 2 && i === 1}
				<Uploader
					class="col-start-1 row-start-1 h-full w-full md:col-start-2"
				/>
			{/if}
			{@render fileItem(file)}
			{#if files.files.length < 2}
				<Uploader class="h-full w-full" />
			{/if}
		{/each}
		{#if files.files.length === 0}
			<Uploader class="col-span-2 h-full w-full" />
		{/if}
	</div>
</div>

<style>
	.file-preview {
		color: var(--fg-on-accent);
		background: linear-gradient(
			145deg,
			color-mix(in srgb, var(--file-type-accent) 18%, white),
			color-mix(in srgb, var(--file-type-accent) 42%, white)
		);
	}

	.conversion-items :global(.file-conversion-card) {
		background-color: #ffffff;
	}
</style>
