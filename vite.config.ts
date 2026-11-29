import { paraglideVitePlugin } from "@inlang/paraglide-js";
import svg from "@poppanator/sveltekit-svg";
import adapter from "@sveltejs/adapter-static";
import { sveltekit } from "@sveltejs/kit/vite";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";
import { resolve } from "node:path";
import { defineConfig, type PluginOption } from "vite";
import wasm from "vite-plugin-wasm";
import basicSsl from "@vitejs/plugin-basic-ssl";

const pandocPath = (path: string) => resolve("node_modules/pandoc-wasm", path);

export default defineConfig(({ command }) => {
	const plugins: PluginOption[] = [
		sveltekit({
			preprocess: vitePreprocess(),
			adapter: adapter(),
			paths: {
				relative: false,
			},
		}),
		paraglideVitePlugin({
			project: "./project.inlang",
			outdir: "./src/lib/paraglide",
		}),
		svg({
			includePaths: ["./src/lib/assets"],
			svgoOptions: {
				multipass: true,
				plugins: [
					{
						name: "preset-default",
					},
					{ name: "removeAttrs", params: { attrs: "(fill|stroke)" } },
				],
			},
		}),
	];

	if (command === "serve") {
		plugins.unshift(wasm(), {
			name: "vert-dev-cross-origin-isolation",
			configureServer(server) {
				// SvelteKit handles some requests before Vite applies server.headers.
				server.middlewares.use((_request, response, next) => {
					response.setHeader("Cross-Origin-Embedder-Policy", "credentialless");
					response.setHeader("Cross-Origin-Opener-Policy", "same-origin");
					next();
				});
			},
		});
		if (process.env.VERT_DEV_HTTPS === "true") {
			plugins.push(basicSsl());
		}
	}

	return {
		plugins,
		resolve: {
			alias: [
				{
					find: "pandoc-wasm/core",
					replacement: pandocPath("src/core.js"),
				},
				{
					// regex so it also matches the "?url" query suffix (a plain string wouldn't)
					find: /^pandoc-wasm\/wasm/,
					replacement: pandocPath("src/pandoc.wasm"),
				},
			],
		},
		worker: {
			plugins: () => [wasm()],
			format: "es",
		},
		optimizeDeps: {
			// Avoid reloading the conversion queue when Pandoc is first imported.
			include: ["pandoc-wasm/core"],
			exclude: [
				"@ffmpeg/core",
				"@ffmpeg/core-mt",
				"@ffmpeg/ffmpeg",
				"@ffmpeg/util",
				"wasm-vips",
			],
		},
		build: {
			target: ["chrome90", "edge90", "firefox90", "safari15"],
		},
	};
});
