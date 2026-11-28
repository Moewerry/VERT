<script>
	import Logo from "#lib/components/visual/svg/Logo.svelte";
	import { resolve } from "$app/paths";
</script>

<a
	class="flex min-h-12 w-[4.25rem] items-center justify-center rounded-xl bg-accent text-on-accent active:bg-accent-alt"
	href={resolve("/")}
	aria-label="VERT"
>
	<span class="h-4 w-12" aria-hidden="true">
		<Logo />
	</span>
</a>
