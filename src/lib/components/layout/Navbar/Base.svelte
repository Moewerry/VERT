<script lang="ts">
	import { beforeNavigate } from "$app/navigation";
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import { m } from "#lib/paraglide/messages";
	import { duration, fade } from "#lib/util/animation";
	import { effects, files, goingLeft } from "#lib/store/index.svelte";
	import clsx from "clsx";
	import { quintOut } from "svelte/easing";
	import AppCenter from "../../visual/svg/AppCenter.svelte";
	import Panel from "../../visual/Panel.svelte";
	import { navigationItems } from "./items";

	const items = $derived(
		navigationItems.map((item) => ({
			...item,
			name: item.name(),
			badge: item.url === "/convert" ? files.files.length : 0,
		})),
	);

	const selectedIndex = $derived(
		items.findIndex((i) => i.activeMatch(page.url.pathname)),
	);

	function returnToAppCenter(event: MouseEvent) {
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
			return;
		event.preventDefault();
		const url = "https://example.com/";
		const appCenter = window.open(url, "_blank");
		if (!appCenter) {
			window.location.replace(url);
			return;
		}
		appCenter.opener = null;
		window.close();
		// Continue in this tab when the browser prevents it from closing.
		window.setTimeout(() => {
			appCenter.close();
			window.location.replace(url);
		}, 150);
	}

	beforeNavigate((e) => {
		const oldIndex = items.findIndex((i) =>
			i.activeMatch(e.from?.url.pathname || ""),
		);
		const newIndex = items.findIndex((i) =>
			i.activeMatch(e.to?.url.pathname || ""),
		);
		if (newIndex < oldIndex) {
			goingLeft.set(true);
		} else {
			goingLeft.set(false);
		}
	});
</script>

{#snippet link(item: (typeof items)[0], active: boolean)}
	{@const Icon = item.icon}
	<a
		href={resolve(item.url)}
		aria-label={item.name}
		aria-current={active ? "page" : undefined}
		class={clsx(
			"relative z-10 flex h-full min-w-0 items-center justify-center overflow-hidden rounded-xl",
			active ? "font-bold text-accent" : "font-medium",
		)}
		draggable={false}
	>
		<div class="grid grid-cols-1 grid-rows-1">
			{#key item.name}
				<div
					class="col-start-1 row-start-1 flex h-full w-full items-center justify-center gap-3"
					in:fade={{
						duration,
						easing: quintOut,
					}}
					out:fade={{
						duration,
						easing: quintOut,
					}}
				>
					<div class="relative">
						<Icon />
						{#if item.badge}
							<div
								class={clsx(
									"absolute -right-1 -top-1 grid h-4 w-fit grid-cols-1 grid-rows-1 overflow-hidden rounded-full bg-badge px-1.5 font-display font-medium text-on-badge",
									active &&
										"ring-1 ring-[--bg-panel-highlight]",
								)}
								style="font-size: 0.7rem;"
								transition:fade={{
									duration,
									easing: quintOut,
								}}
							>
								{#key item.badge}
									<div
										class="col-start-1 row-start-1 flex h-full w-full items-center justify-center"
										in:fade={{
											duration,
											easing: quintOut,
										}}
										out:fade={{
											duration,
											easing: quintOut,
										}}
									>
										{item.badge}
									</div>
								{/key}
							</div>
						{/if}
					</div>
					<p class="min-w-0 hyphens-auto break-all">
						{item.name}
					</p>
				</div>
			{/key}
		</div>
	</a>
{/snippet}

<Panel class="inset-frame flex h-20 w-screen max-w-[778px] items-center gap-3">
	<a
		href="https://example.com/"
		onclick={returnToAppCenter}
		aria-label={m["navbar.back"]()}
		title={m["navbar.back"]()}
		class="flex aspect-square h-full shrink-0 items-center justify-center rounded-xl bg-accent text-on-accent hover:bg-accent-alt active:bg-accent-alt"
	>
		<AppCenter />
	</a>
	<nav
		aria-label={m["navbar.navigation"]()}
		class="desktop-nav relative grid h-full min-w-0 flex-1 auto-cols-fr grid-flow-col"
		style:--item-count={items.length}
	>
		<div
			aria-hidden="true"
			class="active-indicator pointer-events-none absolute inset-y-0 left-0 rounded-xl bg-panel-highlight"
			style:--active-index={Math.max(0, selectedIndex)}
			style:opacity={selectedIndex === -1 ? 0 : 1}
			style:transition={$effects
				? `transform var(--transition) ${duration}ms, opacity var(--transition) ${duration}ms`
				: null}
		></div>
		{#each items as item, i (item.url)}
			{@render link(item, i === selectedIndex)}
		{/each}
	</nav>
</Panel>

<style>
	.desktop-nav {
		--nav-gap: 0.75rem;
		gap: var(--nav-gap);
	}

	.active-indicator {
		width: calc(
			(100% + var(--nav-gap)) / var(--item-count) - var(--nav-gap)
		);
		transform: translateX(
			calc(var(--active-index) * (100% + var(--nav-gap)))
		);
	}
</style>
