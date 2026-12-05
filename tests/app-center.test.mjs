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
const token = "fdcbce52-e028-4f20-8eef-384faf48f298";
const returnUrl = `https://external.example/apps/return?source=${token}`;
const key = "vert.app-center.return";

function environment({
	marker,
	stored,
	blockedStorage = false,
	origin = "https://convert.example.com",
} = {}) {
	const url = new URL("/?keep=1#section", origin);
	if (marker !== undefined) url.searchParams.set("app_center_return", marker);
	const calls = [];
	const storage = new Map(stored ? [[key, stored]] : []);
	const sessionStorage = {
		getItem(k) {
			if (blockedStorage) throw Error("blocked");
			return storage.get(k) ?? null;
		},
		setItem(k, v) {
			if (blockedStorage) throw Error("blocked");
			storage.set(k, v);
		},
		removeItem(k) {
			if (blockedStorage) throw Error("blocked");
			storage.delete(k);
		},
	};
	const exports = {};
	vm.runInNewContext(outputText, {
		exports,
		URL,
		sessionStorage,
		window: {
			location: {
				href: url.href,
				hostname: url.hostname,
				assign: (url) => calls.push(url),
			},
		},
	});
	return {
		exports,
		calls,
		storage,
		click: (overrides = {}) =>
			exports.returnToAppCenter({
				button: 0,
				preventDefault() {},
				...overrides,
			}),
	};
}

test("return always points to the public repository, ignoring stored destinations", () => {
	for (const options of [
		{},
		{ marker: returnUrl },
		{ stored: returnUrl },
		{ blockedStorage: true },
	]) {
		const env = environment(options);
		assert.equal(
			env.exports.APP_CENTER_URL,
			"https://github.com/Moewerry/VERT",
		);
		env.exports.rememberAppCenterReturn();
		env.click();
		assert.deepEqual(env.calls, ["https://github.com/Moewerry/VERT"]);
	}
});

test("legacy marker is removed without changing other URL parts or storing data", () => {
	const env = environment({ marker: returnUrl });
	assert.equal(
		env.exports.rememberAppCenterReturn(),
		"https://convert.example.com/?keep=1#section",
	);
	assert.equal(env.storage.size, 0);
});

test("modified clicks retain native link behavior", () => {
	for (const options of [
		{ button: 1 },
		{ ctrlKey: true },
		{ metaKey: true },
		{ shiftKey: true },
		{ altKey: true },
	]) {
		const env = environment();
		env.click(options);
		assert.deepEqual(env.calls, []);
	}
});
