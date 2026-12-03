<script lang="ts">
	import { m } from "#lib/paraglide/messages";
	import Navbar from "./Base.svelte";
</script>

<div class="hidden w-screen flex-col items-center justify-center gap-3 px-8 py-10 md:flex">
	<Navbar />
	<p class="text-center text-sm leading-relaxed text-muted">
		{m["navbar.privacy_note"]()}
	</p>
</div>
