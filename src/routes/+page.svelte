<script lang="ts">
	import Uploader from "#lib/components/functional/Uploader.svelte";
	import Tooltip from "#lib/components/visual/Tooltip.svelte";
	import { fileTypeAppearance } from "#lib/components/visual/file-type-appearance";
	import { converters } from "#lib/converters";
	import { CheckIcon } from "@lucide/svelte";
	import { m } from "#lib/paraglide/messages";
	import { OverlayScrollbarsComponent } from "overlayscrollbars-svelte";
	import { browser } from "$app/env";
	import "overlayscrollbars/overlayscrollbars.css";
	import { onMount } from "svelte";

	const getSupportedFormats = (name: string) =>
		converters
			.find((c) => c.name === name)
			?.supportedFormats.map(
				(f) =>
					`${f.name}${f.fromSupported && f.toSupported ? "" : "*"}`,
			)
			.join(", ") || "none";

	const getImageFormats = () =>
		Array.from(
			new Set(
				converters
					.filter((c) => ["imagemagick", "libvips"].includes(c.name))
					.flatMap((c) =>
						c.supportedFormats.map(
							(f) =>
								`${f.name}${f.fromSupported && f.toSupported ? "" : "*"}`,
						),
					),
			),
		).join(", ");

	const worker = $derived({
		image: {
			formats: getImageFormats(),
			title: m["upload.cards.images"](),
		},
		audio: {
			formats: getSupportedFormats("ffmpeg"),
			title: m["upload.cards.audio"](),
		},
		doc: {
			formats: getSupportedFormats("pandoc"),
			title: m["upload.cards.documents"](),
		},
	});
	const fileTypes = ["image", "audio", "doc"] as const;

	const getTooltip = (format: string) => {
		const converter = converters.find((c) =>
			c.supportedFormats.some((sf) => sf.name === format),
		);

		const formatInfo = converter?.supportedFormats.find(
			(sf) => sf.name === format,
		);

		if (formatInfo) {
			const direction = formatInfo.fromSupported
				? m["upload.tooltip.direction_input"]()
				: m["upload.tooltip.direction_output"]();
			return m["upload.tooltip.partial_support"]({ direction });
		}
		return "";
	};

	let scrollContainers: HTMLElement[] = $state([]);
	let contentHeights: number[] = $state([]);
	// svelte-ignore state_referenced_locally
	let showBlur = $state(Array(Object.keys(worker).length).fill(false));

	onMount(() => {
		const handleResize = () => {
			for (let i = 0; i < scrollContainers.length; i++) {
				// show bottom blur if scrollable
				const container = scrollContainers[i];
				if (!container) return;
				showBlur[i] = container.scrollHeight > container.clientHeight;
			}
		};

		handleResize();
		window.addEventListener("resize", handleResize);

		return () => {
			window.removeEventListener("resize", handleResize);
		};
	});
</script>

<div class="mx-auto w-full max-w-6xl px-4 md:px-8">
	<div
		class="grid items-center gap-8 md:grid-cols-2 md:gap-12 md:pt-8 lg:gap-16"
	>
		<div class="text-center md:text-left">
			<h1
				class="mb-4 text-balance text-4xl leading-tight tracking-tight md:text-5xl md:leading-tight xl:text-6xl xl:leading-tight"
			>
				{m["upload.title"]()}
			</h1>
			<p class="text-balance text-lg font-normal text-muted md:text-xl">
				{m["upload.subtitle"]()}
			</p>
			<p
				class="mt-3 hidden text-balance text-base font-normal leading-relaxed text-muted md:block"
			>
				{m["navbar.privacy_note"]()}
			</p>
		</div>
		<div class="h-56 md:h-72">
			<Uploader class="h-full w-full" />
		</div>
	</div>

	<div class="mt-12 md:mt-20">
		<div class="grid gap-4 md:grid-cols-3">
			{#if browser}
				{#each fileTypes as fileType, i (fileType)}
					{@const s = worker[fileType]}
					{@const { icon: Icon, accent } =
						fileTypeAppearance[fileType]}
					<div
						class="file-category-card inset-frame flex w-full flex-col gap-4"
					>
						<div
							class="flex flex-wrap items-center justify-between gap-3 md:flex-col md:gap-4"
						>
							<div class="file-category-card-inner">
								<div
									class="file-type-tile rounded-xl p-2"
									style:--file-type-accent={accent}
								>
									<Icon size="20" />
								</div>
								<span>{s.title}</span>
							</div>
							<p
								class="flex items-center justify-center gap-2 whitespace-nowrap"
							>
								<CheckIcon size="20" />
								{m["upload.cards.local_supported"]()}
							</p>
						</div>

						<div
							class="file-category-card-content relative flex-grow"
						>
							<OverlayScrollbarsComponent
								options={{
									scrollbars: {
										autoHide: "move",
										autoHideDelay: 1500,
									},
								}}
								defer
							>
								<div
									class={fileType === "image"
										? "max-md:max-h-[var(--mobile-image-height)] md:h-40"
										: "md:h-40"}
									style:--mobile-image-height={`${contentHeights[1] || 96}px`}
									bind:this={scrollContainers[i]}
									bind:clientHeight={contentHeights[i]}
								>
									<div
										class="relative flex flex-col items-start md:items-center"
									>
										<b
											>{m[
												"upload.cards.supported_formats"
											]()}&nbsp;</b
										>
										<p
											class="flex flex-wrap justify-start text-left leading-tight md:justify-center md:px-2 md:text-center"
										>
											{#each s.formats.split(", ") as format, index (format)}
												{@const isPartial =
													format.endsWith("*")}
												{@const formatName = isPartial
													? format.slice(0, -1)
													: format}
												<span
													class="relative flex items-center text-sm font-normal"
												>
													{#if isPartial}
														<Tooltip
															text={getTooltip(
																formatName,
															)}
														>
															{formatName}<span
																class="text-red-500"
																>*</span
															>
														</Tooltip>
													{:else}
														{formatName}
													{/if}
													{#if index < s.formats.split(", ").length - 1}
														<span>,&nbsp;</span>
													{/if}
												</span>
											{/each}
										</p>
										<p class="hidden md:block"><br /></p>
									</div>
								</div>
							</OverlayScrollbarsComponent>
							<!-- bottom blur if scrollable -->
							{#if showBlur[i]}
								<div
									class="pointer-events-none absolute bottom-0 left-0 h-10 w-full md:block"
									class:hidden={fileType !== "image"}
									style="background: linear-gradient(to top, var(--bg-panel), transparent 65%);"
								></div>
							{/if}
						</div>
					</div>
				{/each}
			{/if}
		</div>
	</div>
</div>

<style lang="postcss">
	.file-category-card {
		@apply relative rounded-2xl bg-panel p-4 md:p-5;
	}

	.file-category-card p {
		@apply text-sm font-normal;
	}

	.file-category-card-inner {
		@apply flex items-center gap-3 text-lg md:justify-center md:text-xl;
	}

	.file-category-card-content {
		@apply flex flex-col justify-between text-center;
	}
</style>
