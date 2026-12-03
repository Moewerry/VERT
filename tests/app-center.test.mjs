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
const returnUrl = `https://example.com/apps/return?source=${token}`;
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

test("direct visits keep their tab, even with no browser history or referrer", () => {
	const env = environment();
	assert.equal(env.exports.rememberAppCenterReturn(), null);
	env.click();
	assert.deepEqual(env.calls, ["https://example.com/apps"]);
});

test("launch marker is captured and removed without losing query or hash", () => {
	const env = environment({ marker: returnUrl });
	assert.equal(
		env.exports.rememberAppCenterReturn(),
		"https://convert.example.com/?keep=1#section",
	);
	assert.equal(env.storage.get(key), returnUrl);
	env.click();
	assert.deepEqual(env.calls, [returnUrl]);
});

test("reload or internal navigation retains the launch link", () => {
	const env = environment({ stored: returnUrl });
	env.exports.rememberAppCenterReturn();
	env.click();
	assert.deepEqual(env.calls, [returnUrl]);
});

test("blocked session storage still permits return during this visit", () => {
	const env = environment({ marker: returnUrl, blockedStorage: true });
	env.exports.rememberAppCenterReturn();
	env.click();
	assert.deepEqual(env.calls, [returnUrl]);
});

test("blocked storage on direct visit safely falls back", () => {
	const env = environment({ blockedStorage: true });
	env.click();
	assert.deepEqual(env.calls, ["https://example.com/apps"]);
});

for (const marker of [
	`https://evil.example/apps/return?source=${token}`,
	`https://example.com.evil.example/apps/return?source=${token}`,
	`https://example.com/account?source=${token}`,
	`https://example.com/apps/return?source=invalid`,
	`http://127.0.0.1:3000/apps/return?source=${token}`,
	`https://user:password@example.com/apps/return?source=${token}`,
	"javascript:alert(1)",
]) {
	test(`untrusted marker falls back and clears an old return link: ${marker}`, () => {
		const env = environment({ marker, stored: returnUrl });
		env.exports.rememberAppCenterReturn();
		env.click();
		assert.equal(env.storage.has(key), false);
		assert.deepEqual(env.calls, ["https://example.com/apps"]);
	});
}

test("local development can return to its local app center", () => {
	const local = `http://127.0.0.1:3000/apps/return?source=${token}`;
	const env = environment({ origin: "http://127.0.0.1:5240", marker: local });
	env.exports.rememberAppCenterReturn();
	env.click();
	assert.deepEqual(env.calls, [local]);
});

test("unexpected return parameters cannot change its destination", () => {
	const env = environment({
		marker: `${returnUrl}&redirect=https://evil.example#fragment`,
	});
	env.exports.rememberAppCenterReturn();
	env.click();
	assert.deepEqual(env.calls, [returnUrl]);
});

for (const overrides of [
	{ metaKey: true },
	{ ctrlKey: true },
	{ shiftKey: true },
	{ altKey: true },
	{ button: 1 },
]) {
	test(`modified click retains native behavior: ${JSON.stringify(overrides)}`, () => {
		const env = environment();
		env.click(overrides);
		assert.deepEqual(env.calls, []);
	});
}
