<script lang="ts">
	import { page } from "$app/state";
	import { duration, transition } from "#lib/util/animation";
	import VertVBig from "#lib/assets/vert-bg.svg?component";
	import { gradientColor } from "#lib/store/index.svelte";
	import { quintOut } from "svelte/easing";
	import { fade } from "#lib/util/animation";
	import { Tween } from "svelte/motion";

	const colors: {
		matcher: (path: string) => boolean;
		color: string;
		at: number;
	}[] = $derived([
		{
			matcher: (path) => path === "/",
			color: "var(--bg-gradient-from)",
			at: 100,
		},
		{
			matcher: (path) => path === "/convert/",
			color: $gradientColor
				? `color-mix(in srgb, ${$gradientColor} 26%, var(--bg))`
				: "var(--bg-gradient-from)",
			at: 25,
		},
		{
			matcher: (path) => ["/settings/", "/privacy/"].includes(path),
			color: "var(--bg-gradient-from)",
			at: 35,
		},
	]);

	const color = $derived(
		Object.values(colors).find((p) => p.matcher(page.url.pathname)) || {
			matcher: () => false,
			color: "transparent",
			at: 0,
		},
	);

	// svelte-ignore state_referenced_locally
	// this is handled in the effect below
	let at = new Tween(color.at, {
		duration,
		easing: quintOut,
	});

	$effect(() => {
		at.set(color.at);
	});

	const maskImage = $derived(
		`linear-gradient(to top, transparent ${100 - at.current}%, black 100%)`,
	);
</script>

{#if page.url.pathname === "/"}
	<div
		class="fixed left-0 top-0 -z-30 flex h-screen w-screen items-center justify-center overflow-hidden"
		transition:fade={{
			duration,
			easing: quintOut,
		}}
	>
		<VertVBig
			class="scale-[200%] fill-accent opacity-[0.16] md:scale-[80%]"
		/>
	</div>
{/if}

<div
	class="pointer-events-none fixed left-0 top-0 -z-40 h-screen w-screen"
	style:background-color={color.color}
	style:mask-image={maskImage}
	style:-webkit-mask-image={maskImage}
	style:transition="background-color {duration}ms {transition}"
></div>
