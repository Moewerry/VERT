## FAQ

This file covers frequently asked questions.

- [Why VERT?](#why-vert)
- [What about analytics?](#what-about-analytics)
- [What libraries does VERT use?](#what-libraries-does-vert-use)
- [Is it possible to fully prevent VERT from making requests to external services?](#is-it-possible-to-fully-prevent-vert-from-making-requests-to-external-services)

### Why VERT?

**File converters have always disappointed us.** They're ugly, riddled with ads, and most importantly, slow. We decided to solve this problem once and for all by making an alternative that solves all those problems, and more.

VERT converts files on your device. There's no need to upload files or wait for a server to return them.

### What about analytics?

We use [Plausible](https://plausible.io/privacy-focused-web-analytics), a privacy-focused analytics tool, to gather completely anonymous statistics. All data is anonymized and aggregated, and no identifiable information is ever sent or stored. You can view the analytics [here](https://ats.vert.sh/vert.sh) and choose to opt out in the [Settings](https://vert.sh/settings/) page.

### Is it possible to fully prevent VERT from making requests to external services?

Set the `PUB_DISABLE_ALL_EXTERNAL_REQUESTS` environment variable to `true` **during build time** to disable requests to external services such as Plausible.

### What libraries does VERT use?

VERT uses FFmpeg for audio conversion, ImageMagick for images and Pandoc for documents. A big thanks to them for maintaining such excellent libraries for so many years.
