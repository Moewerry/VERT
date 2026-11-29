<script lang="ts">
	import { onMount } from "svelte";
	import { converters } from "#lib/converters";
	import { VertFile } from "#lib/types";
	import { EngineVariants } from "#lib/converters/engine-variants.svelte";
	let lines = $state<string[]>([]);
	let busy = $state(false);
	const report = (line: string) => lines.push(line);
	function fixture(kind: string) {
		if (kind === "pandoc")
			return new File(
				["# Loading test\n\nDocument conversion works."],
				"loading.md",
				{ type: "text/markdown" },
			);
		if (kind === "imagemagick") {
			const binary = atob(
				"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC",
			);
			return new File(
				[Uint8Array.from(binary, (c) => c.charCodeAt(0))],
				"loading.png",
				{ type: "image/png" },
			);
		}
		const buffer = new ArrayBuffer(44 + 1600);
		const view = new DataView(buffer);
		const chars = (offset: number, s: string) =>
			[...s].forEach((c, i) =>
				view.setUint8(offset + i, c.charCodeAt(0)),
			);
		chars(0, "RIFF");
		view.setUint32(4, buffer.byteLength - 8, true);
		chars(8, "WAVE");
		chars(12, "fmt ");
		view.setUint32(16, 16, true);
		view.setUint16(20, 1, true);
		view.setUint16(22, 1, true);
		view.setUint32(24, 8000, true);
		view.setUint32(28, 16000, true);
		view.setUint16(32, 2, true);
		view.setUint16(34, 16, true);
		chars(36, "data");
		view.setUint32(40, 1600, true);
		return new File([buffer], "loading.wav", { type: "audio/wav" });
	}
	async function run(names = ["imagemagick", "ffmpeg", "pandoc"]) {
		if (busy) return;
		busy = true;
		lines = [];
		report(`Browser: ${navigator.userAgent}`);
		report(
			`Initial: ${converters.map((c) => c.name + "=" + c.status).join(", ")}`,
		);
		EngineVariants.instance.setMagick("x86");
		EngineVariants.instance.setFfmpeg("st");
		// Exercise compatibility without the newer AbortSignal convenience APIs.
		Object.defineProperty(AbortSignal, "timeout", {
			value: undefined,
			configurable: true,
		});
		Object.defineProperty(AbortSignal, "any", {
			value: undefined,
			configurable: true,
		});
		for (const name of names) {
			const engine = converters.find((c) => c.name === name)!;
			const to =
				name === "pandoc"
					? ".html"
					: name === "ffmpeg"
						? ".mp3"
						: ".jpg";
			const file = new VertFile(fixture(name), to);
			const start = performance.now();
			try {
				await engine.init();
				const ready = performance.now();
				if (engine.status === "error")
					throw new Error("Engine load failed");
				const result = await engine.convert(file, to, {});
				if (!result.file.size) throw new Error("Empty result");
				report(
					`PASS ${name}: ready=${((ready - start) / 1000).toFixed(2)}s, first conversion=${((performance.now() - start) / 1000).toFixed(2)}s, output=${result.file.size} bytes`,
				);
				await result.dispose();
			} catch (error) {
				report(`FAIL ${name}: ${error}`);
			}
		}
		const cacheNames = await caches.keys();
		let count = 0;
		for (const name of cacheNames.filter((n) =>
			n.startsWith("vert-wasm-cache"),
		))
			count += (await (await caches.open(name)).keys()).length;
		report(`Cached engine assets: ${count}`);
		report("DONE");
		busy = false;
	}
	async function scenario(kind: string) {
		if (busy) return;
		for (const name of (await caches.keys()).filter((n) =>
			n.startsWith("vert-wasm-cache"),
		)) {
			if (kind === "cold") {
				await caches.delete(name);
				continue;
			}
			if (kind === "warm") continue;
			const cache = await caches.open(name);
			for (const key of await cache.keys()) {
				if (kind === "missing" && /ffmpeg-core.*\.js$/.test(key.url)) {
					await cache.delete(key);
					break;
				}
				if (kind === "corrupt" && /pandoc.*\.wasm$/.test(key.url)) {
					const response = await cache.match(key);
					const bytes = new Uint8Array(await response!.arrayBuffer());
					bytes[bytes.length - 1] ^= 1;
					await cache.put(
						key,
						new Response(bytes, { headers: response!.headers }),
					);
					break;
				}
			}
		}
		location.href = `/__engine-check?run=${kind}`;
	}
	onMount(() => {
		const runMode = new URL(location.href).searchParams.get("run");
		if (runMode) void run();
	});
</script>

<div style="padding:24px;background:white;color:black">
	<h1>Engine loading verification</h1>
	<p>Temporary test page; conversion runs locally. No files are uploaded.</p>
	<button disabled={busy} onclick={() => run()}>Run all engines</button>
	<button disabled={busy} onclick={() => run(["pandoc"])}
		>Run document only</button
	>
	<button disabled={busy} onclick={() => scenario("cold")}>Cold start</button>
	<button disabled={busy} onclick={() => scenario("warm")}
		>Complete cache</button
	>
	<button disabled={busy} onclick={() => scenario("missing")}
		>Missing asset</button
	>
	<button disabled={busy} onclick={() => scenario("corrupt")}
		>Corrupt asset</button
	>
	<pre style="white-space:pre-wrap">{lines.join("\n")}</pre>
</div>
