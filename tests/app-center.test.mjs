import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = await readFile(
	new URL("../src/lib/util/app-center.ts", import.meta.url),
	"utf8",
);
const { outputText } = ts.transpileModule(source, {
	compilerOptions: {
		module: ts.ModuleKind.CommonJS,
		target: ts.ScriptTarget.ES2022,
	},
});

function environment({
	referrer = "",
	historyLength = 1,
	canClose = false,
} = {}) {
	const calls = [];
	const timers = [];
	const window = {
		history: { length: historyLength },
		closed: false,
		location: {
			assign: (url) => calls.push(["assign", url]),
			replace: (url) => calls.push(["replace", url]),
		},
		close() {
			calls.push(["close"]);
			this.closed = canClose;
		},
		setTimeout: (fn) => timers.push(fn),
	};
	const exports = {};
	vm.runInNewContext(outputText, {
		exports,
		window,
		document: { referrer },
		URL,
	});
	const click = (overrides = {}) =>
		exports.returnToAppCenter({
			button: 0,
			preventDefault: () => calls.push(["preventDefault"]),
			...overrides,
		});
	return { calls, click, flush: () => timers.forEach((fn) => fn()) };
}

for (const [name, options] of [
	["direct URL in a fresh tab", {}],
	[
		"search result with history",
		{ referrer: "https://www.google.com/search?q=vert", historyLength: 2 },
	],
	[
		"search result in a new tab",
		{ referrer: "https://www.google.com/search?q=vert" },
	],
	["app center link hiding its referrer", { referrer: "" }],
	[
		"app center visit in an existing tab",
		{ referrer: "https://example.com/apps", historyLength: 3 },
	],
	["lookalike referrer", { referrer: "https://example.com.example.com/apps" }],
]) {
	test(`${name} preserves the tab and navigates to the app center`, () => {
		const env = environment(options);
		env.click();
		env.flush();
		assert.deepEqual(env.calls, [
			["preventDefault"],
			["assign", "https://example.com/apps"],
		]);
	});
}

test("known app center tab closes when allowed", () => {
	const env = environment({
		referrer: "https://example.com/apps",
		canClose: true,
	});
	env.click();
	env.flush();
	assert.deepEqual(env.calls, [["preventDefault"], ["close"]]);
});

test("blocked close falls back to the app center in the same tab", () => {
	const env = environment({ referrer: "https://example.com/apps" });
	env.click();
	env.flush();
	assert.deepEqual(env.calls, [
		["preventDefault"],
		["close"],
		["replace", "https://example.com/apps"],
	]);
});

for (const overrides of [
	{ metaKey: true },
	{ ctrlKey: true },
	{ shiftKey: true },
	{ altKey: true },
	{ button: 1 },
]) {
	test(`modified click keeps native link behavior: ${JSON.stringify(overrides)}`, () => {
		const env = environment();
		env.click(overrides);
		env.flush();
		assert.deepEqual(env.calls, []);
	});
}
