Engine loading checks

Run `npm run test:engine-assets` for integrity, missing/corrupt cache repair, transparent raw-file retry, concurrent requests, storage failure, legacy abort helpers, and gzip/manifest generation.

For a local browser integration check, temporarily copy `fixtures/engine-loading.svelte` to `src/routes/__engine-check/+page.svelte`, build the app, and serve it with the project's Caddyfile. Open `/__engine-check` on a disposable localhost origin. Remove the temporary route and rebuild before deployment. The fixture disables native AbortSignal.timeout/any and uses the 32-bit/single-thread engine variants.

Observed on 2026-11-30 using local Chrome 158 and Safari 27.0.1: image PNG→JPEG, audio WAV→MP3, and document Markdown→HTML conversions succeeded after cold start, complete cache, one missing asset, and a same-size corrupted Pandoc WASM asset. The document-only cold run cached just its WASM and worker, with other engines left idle. Measurements included initialization and first conversion: cold runs were roughly 0.2–0.8 seconds over localhost; these are not predictions for Internet download speed. Windows and iOS devices and historical browser releases were not available for physical-device testing.

Run `npm run test:cards` to render the actual conversion component and check the complete-cache card (filename visible, spinner before close, conversion disabled), actual-download card (same layout and header spinner), ready button state, and retry view. Download-status tests also confirm that cache hits send no download notification, while missing or corrupt files do. The follow-up browser UI test was stopped by a browser-tool access restriction; these updated card states were verified with component rendering tests, not a completed native browser run.
