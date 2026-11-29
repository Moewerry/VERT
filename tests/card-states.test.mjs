import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { createServer } from "vite";

let server, render, Page, files, file, engine, messages;
before(async () => {
	server = await createServer({
		server: { middlewareMode: true, hmr: false },
		clearScreen: false,
		logLevel: "error",
	});
	// Load the page and its singleton stores in dependency order. Translation
	// compilation can invalidate modules during the first request.
	const modules = [];
	for (const path of [
		"/src/routes/convert/+page.svelte",
		"/src/lib/store/index.svelte.ts",
		"/src/lib/types/file.svelte.ts",
		"/src/lib/converters/index.ts",
		"/src/lib/paraglide/messages.js",
		"svelte/server",
	])
		modules.push(await server.ssrLoadModule(path));
	Page = modules[0].default;
	files = modules[1].files;
	messages = modules[4].m;
	render = modules[5].render;
	engine = modules[3].converters.find((c) => c.name === "pandoc");
	file = new modules[2].VertFile(
		new File(["# Test"], "cached-card.md"),
		".html",
	);
	file.converters = [engine];
	file.conversionSettings = { converter: "pandoc" };
	files.files = [file];
});
after(async () => {
	if (files) files.files = [];
	await server?.close();
});
function markup(status, needsDownload) {
	engine.status = status;
	engine.needsDownload = needsDownload;
	const html = render(Page).body;
	const start = html.indexOf("file-conversion-card");
	assert.ok(start >= 0);
	return html.slice(start);
}
function convertButton(html) {
	return [...html.matchAll(/<button\b[^>]*>/g)]
		.map((m) => m[0])
		.find((tag) =>
			tag.includes(
				`aria-label="${messages["convert.tooltips.convert_file"]()}"`,
			),
		);
}
test("complete cache: normal card, header spinner before close, conversion disabled", () => {
	const html = markup("downloading", false);
	assert.ok(html.includes("cached-card.md"));
	assert.ok(
		!html
			.replace(/<[^>]*>/g, "")
			.includes(
				messages["convert.status.downloading_conversion_files"](),
			),
	);
	const loading = html.indexOf(
		`aria-label="${messages["convert.status.preparing_conversion"]()}"`,
	);
	const close = html.indexOf(
		`aria-label="${messages["convert.tooltips.remove_file"]()}"`,
	);
	assert.ok(loading >= 0 && loading < close);
	assert.match(convertButton(html), /\sdisabled(?:\s|>|=)/);
});
test("actual download: normal card and header spinner, conversion disabled", () => {
	const html = markup("downloading", true);
	assert.ok(
		html.includes(
			`aria-label="${messages["convert.status.preparing_conversion"]()}"`,
		),
	);
	assert.ok(
		!html
			.replace(/<[^>]*>/g, "")
			.includes(messages["convert.status.preparing_conversion"]()),
	);
	assert.ok(html.includes("loader-circle"));
	assert.ok(html.includes("cached-card.md"));
	assert.match(convertButton(html), /\sdisabled(?:\s|>|=)/);
	const loading = html.indexOf(
		`aria-label="${messages["convert.status.preparing_conversion"]()}"`,
	);
	const close = html.indexOf(
		`aria-label="${messages["convert.tooltips.remove_file"]()}"`,
	);
	assert.ok(loading >= 0 && loading < close);
});
test("initialized cache: conversion enabled and loading icon removed", () => {
	const html = markup("ready", false);
	assert.ok(html.includes("cached-card.md"));
	assert.doesNotMatch(convertButton(html), /\sdisabled(?:\s|>|=)/);
	assert.ok(
		!html.includes(
			`aria-label="${messages["convert.status.preparing_conversion"]()}"`,
		),
	);
});
test("failed download: failure message and retry stay available", () => {
	engine.loadFailure = "download";
	const html = markup("error", true);
	assert.ok(
		html.includes(messages["convert.errors.preparation_download_failed"]()),
	);
	assert.ok(html.includes(messages["convert.status.retry_preparation"]()));
});
