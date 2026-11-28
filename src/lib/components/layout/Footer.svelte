<script lang="ts" module>
	import { m } from "#lib/paraglide/messages";

	const year = new Date().getFullYear();
</script>

<footer
	class="pointer-events-none fixed bottom-4 left-6 hidden text-sm text-muted md:block"
>
	<p>{m["footer.copyright"]({ year })}</p>
</footer>
