<script lang="ts">
	import { afterNavigate } from "$app/navigation";
	import { resolve } from "$app/paths";
	import { page } from "$app/state";
	import { m } from "#lib/paraglide/messages";
	import { files } from "#lib/store/index.svelte";
	import { MenuIcon } from "@lucide/svelte";
	import Home from "#lib/components/visual/svg/Home.svelte";
	import Logo from "#lib/components/visual/svg/Logo.svelte";
	import { onMount } from "svelte";
	import { navigationItems } from "./items";
	import { APP_CENTER_URL, returnToAppCenter } from "#lib/util/app-center";

	let drawer: HTMLDialogElement;
	let mounted = $state(false);
	let menuOpen = $state(false);
	let closingAnimation = $state.raw<Animation>();

	function openMenu() {
		if (drawer.open) return;
		drawer.showModal();
		menuOpen = true;
	}

	function finishClose() {
		if (drawer?.open) drawer.close();
		closingAnimation?.cancel();
		closingAnimation = undefined;
		menuOpen = false;
	}

	function closeMenu() {
		if (!drawer?.open || closingAnimation) return;
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
			finishClose();
			return;
		}

		const animation = drawer.animate(
			[
				{ transform: getComputedStyle(drawer).transform },
				{ transform: "translateX(100%)" },
			],
			{ duration: 180, easing: "ease-in", fill: "forwards" },
		);
		closingAnimation = animation;
		animation.onfinish = finishClose;
	}

	function handleCloseRequest(event: Event) {
		event.preventDefault();
		closeMenu();
	}

	afterNavigate(closeMenu);

	onMount(() => {
		mounted = true;
		const desktop = window.matchMedia("(min-width: 768px)");
		const handleBreakpoint = () => {
			if (desktop.matches) finishClose();
		};
		desktop.addEventListener("change", handleBreakpoint);
		return () => {
			desktop.removeEventListener("change", handleBreakpoint);
			closingAnimation?.cancel();
		};
	});
</script>

<header
	class="pointer-events-none sticky top-0 z-30 px-4 pb-6 pt-[max(0.75rem,env(safe-area-inset-top))] md:hidden"
>
	<div
		class="mx-auto flex max-w-[40rem] items-center justify-end [&>*]:pointer-events-auto"
	>
		<button
			type="button"
			aria-label={m["navbar.open_menu"]()}
			aria-haspopup="dialog"
			aria-controls="mobile-navigation"
			aria-expanded={menuOpen}
			disabled={!mounted}
			class="icon-button bg-panel"
			onclick={openMenu}
		>
			<MenuIcon size={20} aria-hidden="true" />
		</button>
	</div>
</header>

<dialog
	id="mobile-navigation"
	aria-label={m["navbar.navigation"]()}
	bind:this={drawer}
	class:closing={!!closingAnimation}
	onclose={() => (menuOpen = drawer.open)}
	oncancel={handleCloseRequest}
	onkeydown={(event) => {
		if (event.key === "Escape") handleCloseRequest(event);
	}}
	onpointerdown={(event) => {
		if (event.target === drawer) closeMenu();
	}}
	class="fixed inset-y-0 left-auto right-0 m-0 h-dvh max-h-none w-[min(19rem,84vw)] max-w-none overflow-y-auto overscroll-contain border-0 bg-panel text-foreground md:hidden"
>
	<div
		class="flex min-h-full flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[calc(1.5rem+env(safe-area-inset-top))]"
	>
		<div class="mb-6 flex items-center">
			<a
				href={resolve("/")}
				aria-label="VERT"
				onclick={closeMenu}
				class="flex h-12 w-20 items-center justify-center rounded-xl bg-accent text-on-accent hover:bg-accent-alt active:bg-accent-alt"
			>
				<span class="h-4 w-14" aria-hidden="true"><Logo /></span>
			</a>
		</div>
		<nav
			aria-label={m["navbar.navigation"]()}
			class="flex flex-1 flex-col gap-2"
		>
			{#each navigationItems as item (item.url)}
				{@const Icon = item.icon}
				{@const count =
					item.url === "/convert" ? files.files.length : 0}
				<a
					href={resolve(item.url)}
					aria-current={item.activeMatch(page.url.pathname)
						? "page"
						: undefined}
					class="menu-link"
					onclick={closeMenu}
				>
					<Icon size={20} aria-hidden="true" class="shrink-0" />
					<span class="min-w-0 flex-1 break-words">{item.name()}</span
					>
					{#if count}
						<span
							class="min-w-6 rounded-full bg-accent px-1.5 text-center text-xs leading-6 text-on-accent"
							aria-hidden="true"
						>
							{count > 99 ? "99+" : count}
						</span>
						<span class="sr-only">{count}</span>
					{/if}
				</a>
			{/each}
			<a
				href={APP_CENTER_URL}
				class="menu-link"
				onclick={(event) => {
					closeMenu();
					returnToAppCenter(event);
				}}
			>
				<span class="flex size-5 shrink-0 items-center justify-center [&>svg]:size-5" aria-hidden="true">
					<Home />
				</span>
				<span class="min-w-0 flex-1 break-words"
					>{m["navbar.back"]()}</span
				>
			</a>
		</nav>
		<p class="mt-6 text-sm leading-relaxed text-muted">
			{m["navbar.privacy_note"]()}
		</p>
	</div>
</dialog>

<style lang="postcss">
	:global(html:has(#mobile-navigation[open])) {
		overflow: hidden;
	}

	dialog::backdrop {
		background: rgb(36 31 24 / 20%);
	}

	@media (prefers-reduced-motion: no-preference) {
		dialog::backdrop {
			transition: opacity 180ms ease-in;
		}

		dialog.closing::backdrop {
			opacity: 0;
		}

		dialog[open] {
			animation: slide-in 180ms ease-out;
		}
	}

	@keyframes slide-in {
		from {
			transform: translateX(100%);
		}
	}

	.icon-button {
		@apply grid h-11 w-11 shrink-0 place-items-center rounded-xl text-foreground hover:bg-panel-highlight active:bg-panel-highlight;
	}

	.menu-link {
		@apply flex min-h-11 items-center gap-3 rounded-xl bg-[--bg-nav-item] px-4 py-2 text-foreground hover:bg-panel-highlight active:bg-panel-highlight;
	}

	.menu-link[aria-current="page"] {
		@apply bg-panel-highlight font-bold text-accent;
	}
</style>
