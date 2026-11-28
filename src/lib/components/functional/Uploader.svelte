<script lang="ts">
	import { UploadIcon } from "@lucide/svelte";
	import clsx from "clsx";
	import { onMount } from "svelte";
	import { dropping, effects, files } from "#lib/store/index.svelte";
	import { goto } from "$app/navigation";
	import { resolve } from "$app/paths";
	import { m } from "#lib/paraglide/messages";

	type Props = {
		class?: string;
	};

	const { class: classList }: Props = $props();

	let uploaderButton = $state<HTMLButtonElement>();
	let fileInput = $state<HTMLInputElement>();

	const uploadFiles = async () => {
		if (!fileInput) return;
		fileInput.click();
	};

	const handleFileChange = async () => {
		if (!fileInput) return;
		const oldLength = files.files.length;
		await files.addAsync(fileInput.files);
		if (files.files.length !== oldLength) goto(resolve("/convert"));
	};

	onMount(() => {
		const handler = (e: Event) => {
			e.preventDefault();
			return false;
		};

		uploaderButton?.addEventListener("dragover", handler);
		uploaderButton?.addEventListener("dragenter", handler);
		uploaderButton?.addEventListener("dragleave", handler);
		uploaderButton?.addEventListener("drop", handler);

		return () => {
			uploaderButton?.removeEventListener("dragover", handler);
			uploaderButton?.removeEventListener("dragenter", handler);
			uploaderButton?.removeEventListener("dragleave", handler);
			uploaderButton?.removeEventListener("drop", handler);
		};
	});
</script>

<input
	bind:this={fileInput}
	type="file"
	multiple
	class="hidden"
	onchange={handleFileChange}
/>

<button
	onclick={uploadFiles}
	bind:this={uploaderButton}
	class:drag-active={$dropping}
	class={clsx(
		"inset-frame flex flex-col items-center justify-center rounded-2.5xl bg-[--bg-upload] px-4 duration-200 hover:scale-[1.01] active:scale-100",
		!$effects && "!scale-100",
		classList,
	)}
>
	<span
		class="upload-icon flex h-12 w-12 items-center justify-center rounded-xl bg-accent p-3 text-on-accent md:h-16 md:w-16 md:rounded-2xl md:p-4"
	>
		<UploadIcon class="h-full w-full" />
	</span>
	<span
		class="mt-3 text-center font-display text-lg font-semibold md:mt-4 md:text-2xl"
	>
		{m["upload.uploader.text"]({
			action: m["upload.uploader.convert"](),
		})}
	</span>
</button>

<style>
	button {
		--frame-border-width: 2px;
		--frame-border-style: dashed;
	}

	button:hover,
	button:focus-visible,
	button.drag-active {
		--frame-border-color: var(--accent-alt);
	}

	button:hover .upload-icon,
	button:focus-visible .upload-icon {
		background-color: var(--accent-alt);
	}
</style>
