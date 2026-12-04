<script lang="ts">
	import { onMount } from "svelte";
	import { goto, beforeNavigate, afterNavigate } from "$app/navigation";
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import { rememberAppCenterReturn } from "#lib/util/app-center";

	import { PUB_PLAUSIBLE_URL, PUB_HOSTNAME } from "$app/env/public";
	import { DISABLE_ALL_EXTERNAL_REQUESTS, VERT_NAME } from "#lib/util/consts";
	import * as Layout from "#lib/components/layout";
	import * as Navbar from "#lib/components/layout/Navbar";
	import { Settings } from "#lib/sections/settings/index.svelte";
	import { files, isMobile, dropping } from "#lib/store/index.svelte";
	import "#lib/css/app.scss";
	import { browser } from "$app/env";
	import { initStores } from "#lib/util/animation";
	import { ToastManager } from "#lib/util/toast.svelte";
	import { m } from "#lib/paraglide/messages";
	import { log } from "#lib/util/logger.svelte";

	let { children } = $props();
	const pageDescription =
		"使用 VERT 快速转换图片、音频和文档。文件直接在设备上处理。";
	let isAprilFools = $state(false);
	let enablePlausible = $derived(
		!!PUB_PLAUSIBLE_URL &&
			Settings.instance.settings.plausible &&
			!DISABLE_ALL_EXTERNAL_REQUESTS,
	);

	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	let scrollPositions = new Map<string, number>();

	beforeNavigate((nav) => {
		if (!nav.from || !$isMobile) return;
		scrollPositions.set(nav.from.url.pathname, window.scrollY);
	});

	afterNavigate((nav) => {
		if (!$isMobile) return;
		const scrollY = nav.to
			? scrollPositions.get(nav.to.url.pathname) || 0
			: 0;
		window.scrollTo(0, scrollY);
	});

	const dropFiles = async (e: DragEvent) => {
		e.preventDefault();
		dropping.set(false);
		const oldLength = files.files.length;
		await files.addAsync(e.dataTransfer?.files);
		if (files.files.length !== oldLength) goto(resolve("/convert"));
	};

	const handleDrag = (e: DragEvent, drag: boolean) => {
		e.preventDefault();
		dropping.set(drag);
	};

	const handlePaste = async (e: ClipboardEvent) => {
		const clipboardData = e.clipboardData;
		if (!clipboardData || !clipboardData.files.length) return;
		e.preventDefault();
		const oldLength = files.files.length;
		await files.addAsync(clipboardData.files);
		if (files.files.length !== oldLength) goto(resolve("/convert"));
	};

	onMount(() => {
		const cleanUrl = rememberAppCenterReturn();
		if (cleanUrl)
			void goto(cleanUrl, {
				state: page.state,
				shallow: true,
				replace: true,
			});

		const now = new Date();
		isAprilFools = now.getDate() === 1 && now.getMonth() === 3;

		initStores();

		const handleResize = () => {
			isMobile.set(window.innerWidth <= 768);
		};

		isMobile.set(window.innerWidth <= 768); // initial page load
		window.addEventListener("resize", handleResize); // handle window resize
		window.addEventListener("paste", handlePaste);

		Settings.instance.load();
		// Allow the mounted page to paint before dismissing the HTML boot screen.
		let readyFrame = requestAnimationFrame(() => {
			readyFrame = requestAnimationFrame(() => {
				window.dispatchEvent(new Event("vert:ready"));
			});
		});

		// detect if insecure context
		if (!window.isSecureContext) {
			log(
				["layout"],
				"Insecure context (HTTP) detected, some features may not work as expected.",
			);
			ToastManager.add({
				type: "warning",
				message: m["toast.insecure_context"](),
				disappearing: false,
			});
		}

		return () => {
			cancelAnimationFrame(readyFrame);
			window.removeEventListener("paste", handlePaste);
			window.removeEventListener("resize", handleResize);
		};
	});

	$effect(() => {
		if (PUB_PLAUSIBLE_URL && !enablePlausible && browser) {
			// reset pushState on opt-out so that plausible stops firing events on page navigation
			history.pushState = History.prototype.pushState;
		}
	});
</script>

<svelte:head>
	<title>VERT｜全能文件转换</title>
	<meta name="theme-color" content="#fffaf2" />
	<meta name="title" content="{VERT_NAME} — 免费文件转换工具" />
	<meta name="description" content={pageDescription} />
	<meta property="og:url" content="https://vert.sh" />
	<meta property="og:type" content="website" />
	<meta property="og:title" content="{VERT_NAME} — 免费文件转换工具" />
	<meta property="og:description" content={pageDescription} />
	<meta property="og:image" content="https://vert.sh/VERT_Feature.webp" />
	<meta name="twitter:card" content="summary_large_image" />
	<meta property="twitter:domain" content="vert.sh" />
	<meta property="twitter:url" content="https://vert.sh" />
	<meta property="twitter:title" content="{VERT_NAME} — 免费文件转换工具" />
	<meta property="twitter:description" content={pageDescription} />
	<meta
		property="twitter:image"
		content="https://vert.sh/VERT_Feature.webp"
	/>
	<link rel="manifest" href="/manifest.json" />
	<link rel="canonical" href="https://vert.sh/" />
	{#if enablePlausible}
		<script
			defer
			data-domain={PUB_HOSTNAME || "vert.sh"}
			src="{PUB_PLAUSIBLE_URL}/js/script.js"
		></script>
	{/if}
	{#if isAprilFools}
		<style>
			* {
				font-family: "Comic Sans MS", "Comic Sans", cursive !important;
			}
		</style>
	{/if}
</svelte:head>

<div
	class="flex h-full min-h-screen w-full flex-col overflow-x-clip md:overflow-x-hidden"
	ondrop={dropFiles}
	ondragenter={(e) => handleDrag(e, true)}
	ondragover={(e) => handleDrag(e, true)}
	ondragleave={(e) => handleDrag(e, false)}
	role="region"
>
	<Layout.UploadRegion />

	<Navbar.Mobile />
	<Navbar.Desktop />

	<!--
		SvelteKit throws the following warning when developing - safe to ignore as we render the children in this component:
		`<slot />` or `{@render ...}` tag missing — inner content will not be rendered
		-->
	<Layout.PageContent {children} />

	<Layout.Toasts />
	<Layout.Dialogs />

	<Layout.Footer />
</div>

<!-- Gradients placed here to prevent it overlapping in transitions -->
<Layout.Gradients />
