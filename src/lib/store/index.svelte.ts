import {
	byNative,
	categories,
	categoryByConverter,
	converters,
} from "#lib/converters";
import type { Converter } from "#lib/converters/converter.svelte";
import { m } from "#lib/paraglide/messages";
import { VertFile } from "#lib/types";
import { conversionConcurrency, GB } from "#lib/util/consts";
import { formatError } from "#lib/util/error";
import { formatFilename } from "#lib/util/file";
import { error, log } from "#lib/util/logger.svelte";
import { readSettings } from "#lib/util/settings";
import { ToastManager } from "#lib/util/toast.svelte";
import { browser } from "$app/env";
import PQueue from "p-queue";
import sanitizeHtml from "sanitize-html";
import { get, readable, writable } from "svelte/store";

export type ClearFileStatus = "completed" | "failed" | "unprocessable" | "all";

class Files {
	public files = $state<VertFile[]>([]);
	public queueRunning = $state(false);
	public stopping = $state(false);
	public downloadingAll = $state(false);
	private queue: {
		queue: PQueue;
		stopped: boolean;
		stop: () => void;
	} | null = null;

	public async remove(file: VertFile): Promise<void> {
		this.files = this.files.filter((entry) => entry !== file);
		await file.dispose();
		await file.cancel();
	}

	public async removeAll(): Promise<void> {
		await Promise.all([...this.files].map((file) => this.remove(file)));
	}

	private matchesClearStatus(
		file: VertFile,
		status: ClearFileStatus,
	): boolean {
		if (status === "all") return true;
		if (file.processing) return false;

		switch (status) {
			case "completed":
				return !!file.result;
			case "failed":
				return file.failed;
			case "unprocessable":
				return (
					!file.result &&
					!file.isConverting &&
					this.cannotProcess(file)
				);
		}
	}

	private cannotProcess(file: VertFile): boolean {
		if (file.isLarge() || file.converters.length === 0) return true;
		if (file.to && file.canConvertTo(file.to, true)) return false;

		return !Object.values(categories).some(({ formats }) =>
			formats.some((format) => file.canConvertTo(format, true)),
		);
	}

	public canClear(status: ClearFileStatus): boolean {
		return this.files.some((file) => this.matchesClearStatus(file, status));
	}

	public async clear(status: ClearFileStatus): Promise<void> {
		const matches = this.files.filter((file) =>
			this.matchesClearStatus(file, status),
		);
		await Promise.all(matches.map((file) => this.remove(file)));
	}

	private getRequiredConverters(file: VertFile): Converter[] {
		if (file.isZip()) return file.converters;

		const compatibleConverters = file.findConverters([file.from, file.to]);
		const selectedConverterName = file.conversionSettings.converter;

		if (!selectedConverterName) return compatibleConverters;

		const selectedConverter = compatibleConverters.find(
			(converter) => converter.name === selectedConverterName,
		);

		return selectedConverter ? [selectedConverter] : compatibleConverters;
	}

	public isReady(file: VertFile): boolean {
		const requiredConverters = this.getRequiredConverters(file);
		if (requiredConverters.length === 0) return false;

		return (
			!file.processing &&
			requiredConverters.some((converter) => converter.isReady())
		);
	}

	// preload first required converter when added to list (or changing format)
	public preloadConverters(file: VertFile): void {
		const [preferred] = this.getRequiredConverters(file);
		void preferred?.init();
	}

	private getDefaultTargetFormat(file: VertFile, formats: string[]): string {
		return (
			formats.find(
				(format) =>
					format !== file.from && file.canConvertTo(format, true),
			) ?? ""
		);
	}

	public requiredConverters = $derived(
		Array.from(
			new Set(
				this.files.flatMap((file) => this.getRequiredConverters(file)),
			),
		),
	);

	public ready = $derived(
		this.files.length === 0
			? false
			: this.files.some((file) => this.isReady(file)),
	);

	public allReady = $derived(
		this.files.length === 0
			? false
			: this.files.every((file) => this.isReady(file)),
	);

	public results = $derived(this.files.some((file) => file.result));

	private thumbnailQueue = new PQueue({
		concurrency: browser ? navigator.hardwareConcurrency || 4 : 4,
	});

	private _addThumbnail = async (file: VertFile) => {
		this.thumbnailQueue.add(async () => {
			try {
				if (file.blobUrl?.startsWith("blob:"))
					URL.revokeObjectURL(file.blobUrl);

				file.blobUrl = await this._generateImageThumbnail(file.file);
			} catch (e) {
				error(["files"], e);
			}
		});
	};

	private async _generateImageThumbnail(
		file: File,
	): Promise<string | undefined> {
		const maxSize = 180;
		const image = new Image();
		const imageUrl = URL.createObjectURL(file);

		try {
			await new Promise((resolve, reject) => {
				image.onload = resolve;
				image.onerror = reject;
				image.src = imageUrl;
			});

			const canvas = document.createElement("canvas");
			const ctx = canvas.getContext("2d");
			if (!ctx) return undefined;

			const { width, height } = image;

			const scale = Math.max(maxSize / width, maxSize / height);
			canvas.width = width * scale;
			canvas.height = height * scale;
			ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

			// check if completely transparent
			const imageData = ctx.getImageData(
				0,
				0,
				canvas.width,
				canvas.height,
			);
			const isTransparent = Array.from(imageData.data).every(
				(value, index) => {
					return (index + 1) % 4 !== 0 || value === 0;
				},
			);
			if (isTransparent) {
				canvas.remove();
				return undefined;
			}

			const url = canvas.toDataURL();
			canvas.remove();
			return url;
		} finally {
			URL.revokeObjectURL(imageUrl);
		}
	}

	private async _handleZipFile(input: VertFile): Promise<void> {
		const file = input.file;
		try {
			log(["files"], `extracting zip file: ${file.name}`);

			const { extractZip } = await import("#lib/util/file");
			const entries = await extractZip(file);

			const totalEntries = entries.length;
			log(["files"], `extracted ${totalEntries} files from zip`);

			// check if all files in zip use the same converter and are compatible
			// eslint-disable-next-line svelte/prefer-svelte-reactivity
			const convertersUsed = new Set<string>();
			let incompatibleFiles = false;
			const archiveFiles: VertFile[] = [];

			for (const { filename, data } of entries) {
				const member = new VertFile(
					new File([new Uint8Array(data)], filename, {
						type: "application/octet-stream",
					}),
					".zip",
				);
				await member.checkFileType();
				archiveFiles.push(member);
				const format = member.from;
				if (!format || format === ".zip") {
					incompatibleFiles = true;
					continue;
				}

				const converter = [...converters]
					.sort(byNative(format))
					.find((c) => c.formatStrings().includes(format));

				if (converter) convertersUsed.add(converter.name);
				else incompatibleFiles = true;
			}

			const converterCount = convertersUsed.size;
			const canConvertAsOne = converterCount === 1 && !incompatibleFiles;

			log(
				["files"],
				`extracted ${entries.length} files from zip (converters: ${converterCount}, compatible: ${canConvertAsOne})`,
			);

			if (canConvertAsOne) {
				// all files use same converter - add zip as a single VertFile file
				const vf = input;
				vf.archiveFormats = archiveFiles.map((member) => member.from);
				const [mainConverter] = convertersUsed;
				vf.converters = converters.filter(
					(c) => c.name === mainConverter,
				);
				const type = categoryByConverter[mainConverter] ?? "unknown";
				vf.to = this.getDefaultTargetFormat(
					vf,
					categories[type]?.formats ?? [],
				);
				vf.conversionSettings = {
					...vf.conversionSettings,
					converter: mainConverter,
				};
				this.files.push(vf);
				this.preloadConverters(vf);

				ToastManager.add({
					type: "success",
					message: m["convert.archive_file.detected"]({
						type: m[`convert.archive_file.${type}`](),
						filename: file.name,
					}),
				});
			} else {
				// mixed converters/incompatible files - extract all individually
				for (const file of archiveFiles) {
					file.to = file.from;
					await this._add(file);
				}

				ToastManager.add({
					type: "success",
					message: m["convert.archive_file.extracted"]({
						filename: file.name,
						extract_count: entries.length,
						ignore_count: 0,
					}),
				});
			}
		} catch (e) {
			error(["files"], `error processing zip file: ${e}`);
			throw e;
		}
	}

	private async _add(file: VertFile | File) {
		const input =
			file instanceof VertFile ? file : new VertFile(file, ".zip");
		const explicitTarget =
			file instanceof VertFile && file.to !== file.from ? file.to : "";
		await input.checkFileType();
		// if zip, extract and add contents
		const isZip = input.from === ".zip";
		if (isZip && !input.archiveFormats) {
			try {
				await this._handleZipFile(input);
			} catch (err) {
				error(["files"], `error extracting zip file: ${err}`);
				ToastManager.add({
					type: "error",
					message: m["convert.archive_file.extract_error"]({
						filename: input.file.name,
						error: formatError(err),
					}),
				});
			}
			return;
		}
		const format = input.from;
		if (!format) {
			log(["files"], `no extension found for ${file.name}`);
			return;
		}
		const converter = [...converters]
			.sort(byNative(format))
			.find((converter) => converter.formatStrings().includes(format));
		if (!converter) {
			log(["files"], `no converter found for ${file.name}`);
			input.to = "";
			this.files.push(input);
			return;
		}
		const category = input.isAnimatedImage
			? "image"
			: categoryByConverter[converter.name];
		const candidates =
			categories[category]?.formats ?? converter.formatStrings();
		input.to =
			explicitTarget &&
			explicitTarget !== format &&
			input.canConvertTo(explicitTarget, true)
				? explicitTarget
				: this.getDefaultTargetFormat(input, candidates);
		this.files.push(input);
		if (!input.to) {
			log(["files"], `no output format found for ${file.name}`);
			return;
		}
		if (category === "image") this._addThumbnail(input);
		this.preloadConverters(input);
	}

	private addFile(input: VertFile | File): Promise<void> {
		return this._add(input).catch((err) => {
			error(["files"], `error adding file ${input.name}: ${err}`);
			ToastManager.add({
				type: "error",
				message: m["workers.errors.general"]({
					file: input.name,
					message: formatError(err),
				}),
			});
		});
	}

	public add(file: VertFile | null | undefined): void;
	public add(file: File | null | undefined): void;
	public add(file: File[] | null | undefined): void;
	public add(file: VertFile[] | null | undefined): void;
	public add(file: FileList | null | undefined): void;
	public add(
		file:
			VertFile | File | VertFile[] | File[] | FileList | null | undefined,
	) {
		if (!file) return;
		if (Array.isArray(file) || file instanceof FileList) {
			for (const f of file) void this.addFile(f);
		} else {
			void this.addFile(file);
		}
	}

	// like add(), but resolves once all files have finished being added
	public addAsync(file: VertFile | null | undefined): Promise<void>;
	public addAsync(file: File | null | undefined): Promise<void>;
	public addAsync(file: File[] | null | undefined): Promise<void>;
	public addAsync(file: VertFile[] | null | undefined): Promise<void>;
	public addAsync(file: FileList | null | undefined): Promise<void>;
	public async addAsync(
		file:
			VertFile | File | VertFile[] | File[] | FileList | null | undefined,
	) {
		if (!file) return;
		if (Array.isArray(file)) {
			await Promise.all(file.map((f) => this.addFile(f)));
		} else if (file instanceof FileList) {
			await Promise.all(Array.from(file).map((f) => this.addFile(f)));
		} else {
			await this.addFile(file);
		}
	}

	public async convertAll() {
		if (this.queueRunning || this.stopping) return;

		const inputs = [...this.files];
		let stop = () => {};
		const stopped = new Promise<void>((resolve) => {
			stop = resolve;
		});
		const queue = {
			queue: new PQueue({ concurrency: conversionConcurrency() }),
			stopped: false,
			stop,
		};

		this.queue = queue;
		this.queueRunning = true;
		try {
			const results = await Promise.allSettled(
				inputs.map((file) =>
					queue.queue.add(async () => {
						if (queue.stopped || !this.files.includes(file)) return;
						await Promise.race([file.convert(), stopped]);
					}),
				),
			);
			for (const [index, result] of results.entries()) {
				if (result.status === "rejected")
					error(
						["files", "convert"],
						`batch conversion failed for file ${index + 1} (${inputs[index].name}): ${result.reason}`,
					);
			}
		} finally {
			this.queue = null;
			this.queueRunning = false;
		}
	}

	public async stopConversions(): Promise<void> {
		if (this.stopping) return;

		this.stopping = true;
		const queue = this.queue;
		if (queue) {
			queue.stopped = true;
			queue.queue.pause();
		}

		try {
			await Promise.all(this.files.map((file) => file.cancel()));
			queue?.stop();
			queue?.queue.start();
			await queue?.queue.onIdle();
			log(["files", "convert"], `stopped batch conversions`);
		} catch (err) {
			error(
				["files", "convert"],
				`error stopping batch: ${formatError(err)}`,
			);
			ToastManager.add({ type: "error", message: formatError(err) });
		} finally {
			queue?.stop();
			queue?.queue.start();
			this.stopping = false;
		}
	}

	public async downloadAll() {
		const completed = this.files.filter((file) => file.result);
		if (this.downloadingAll || completed.length === 0) return;

		this.downloadingAll = true;
		try {
			await this.saveArchive(completed);
		} catch (err) {
			error(["files", "download"], formatError(err));
			ToastManager.add({
				type: "error",
				message: m["convert.errors.download_failed"](),
			});
		} finally {
			this.downloadingAll = false;
		}
	}

	private async saveArchive(completed: VertFile[]) {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const dlFiles: any[] = [];
		const filenames: string[] = [];

		for (let i = 0; i < completed.length; i++) {
			const file = completed[i];
			const result = file.result;

			if (!result) {
				error(["files"], "no result found");
				continue;
			}

			let to = result.to;
			if (!to.startsWith(".")) to = `.${to}`;

			filenames.push(file.file.name.replace(/\.[^/.]+$/, "") + to);
		}

		let totalSize = 0;

		for (let i = 0; i < completed.length; i++) {
			const file = completed[i];
			const result = file.result;

			if (!result) continue;

			let filename = filenames[i];

			// check if this filename appears more than once
			const isDuplicate =
				filenames.filter((name) => name === filename).length > 1;
			if (isDuplicate) {
				const nameParts = filename.lastIndexOf(".");
				const nameWithoutExt = filename.substring(0, nameParts);
				const ext = filename.substring(nameParts);
				filename = `${nameWithoutExt} (${i + 1})${ext}`;
			}

			totalSize += result.file.size;
			dlFiles.push({
				name: filename,
				lastModified: Date.now(),
				input: result.file.stream(),
			});
		}

		const { downloadZip } = await import("client-zip");
		const size = (totalSize / (1024 * 1024)).toFixed(2);
		log(
			["files"],
			`adding ${dlFiles.length} files into zip (size: ${size}MB)...`,
		);
		ToastManager.add({
			type: "info",
			message: m["convert.panel.download_all_toast"]({
				count: dlFiles.length,
				size,
			}),
		});
		const blob = await downloadZip(dlFiles, "converted.zip").blob();

		const url = URL.createObjectURL(blob);

		const settings = readSettings<{ filenameFormat?: string }>();
		const filenameFormat = settings.filenameFormat || "VERT_%name%";

		const a = document.createElement("a");
		a.href = url;
		a.download = `${formatFilename(filenameFormat, "Multi")}.zip`;
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 30_000);
		a.remove();
	}
}

export const files = new Files();
export const gradientColor = writable("");
export const goingLeft = writable(false);
export const dropping = writable(false);

export const isMobile = writable(false);
export const effects = readable(true);

export function link(
	tag: string | string[],
	text: string,
	links: string | string[],
	newTab?: boolean | boolean[],
	className?: string | string[],
) {
	if (!text) return "";

	const tags = Array.isArray(tag) ? tag : [tag];
	const linksArr = Array.isArray(links) ? links : [links];
	const newTabArr = Array.isArray(newTab) ? newTab : [newTab];
	const classArr = Array.isArray(className) ? className : [className];

	let result = text;

	tags.forEach((t, i) => {
		const link = linksArr[i] ?? "#";
		const target = newTabArr[i]
			? 'target="_blank" rel="noopener noreferrer"'
			: "";
		const cls = classArr[i] ? `class="${classArr[i]}"` : "";

		const regex = new RegExp(`\\[${t}\\](.*?)\\[\\/${t}\\]`, "g");
		result = result.replace(
			regex,
			(_, inner) => `<a href="${link}" ${target} ${cls} >${inner}</a>`,
		);
	});

	return result;
}

export function sanitize(
	html: string,
	allowedTags: string[] = ["a", "b", "code", "br"],
): string {
	return sanitizeHtml(html, {
		allowedTags: allowedTags,
		allowedAttributes: {
			a: ["href", "target", "rel", "class"],
			"*": ["class"],
		},
		allowedSchemes: ["http", "https", "mailto", "blob"],
	});
}

/**
 * Binary search for a max value without knowing the exact value, only that it
 * can be under or over It dose not test every number but instead looks for
 * 1,2,4,8,16,32,64,128,96,95 to figure out that you thought about #96 from
 * 0-infinity
 *
 * @example findFirstPositive(x => matchMedia(`(max-resolution: ${x}dpi)`).matches)
 * @author Jimmy Wärting
 * @see {@link https://stackoverflow.com/a/72124984/1008999}
 * @param {function} f The function to run the test on (should return truthy or falsy values)
 * @param {bigint} [b=1] Where to start looking from
 * @param {function} d privately used to calculate the next value to test
 * @returns {bigint} Integer
 */
function findFirstPositive(
	f: (x: bigint) => number,
	b = 1n,
	d = (e: bigint, g: bigint, c?: bigint): bigint =>
		g < e
			? -1n
			: 0 < f((c = (e + g) >> 1n))
				? c == e || 0 >= f(c - 1n)
					? c
					: d(e, c - 1n)
				: d(c + 1n, g),
): bigint {
	for (; 0 >= f(b); b <<= 1n);
	return d(b >> 1n, b) - 1n;
}

export const getMaxArrayBufferSize = (): number => {
	if (typeof window === "undefined") return 2 * GB; // default for SSR

	// lmao uh mobile devices definitely have a much lower limit and using binary search here
	// was causing crashes especially on iOS, so just return 2GB to be safe :p
	if (get(isMobile)) {
		log(
			["converters"],
			`mobile device likely detected, using 2GB fallback for max ArrayBuffer size`,
		);
		// don't save to localStorage, since it can always be a false positive or the user's browser window is simply just small
		return 2 * GB;
	}

	// check cache first
	const cached = localStorage.getItem("maxArrayBufferSize");
	if (cached) {
		const parsed = Number(cached);
		log(
			["converters"],
			`using cached max ArrayBuffer size: ${parsed} bytes`,
		);
		if (!isNaN(parsed) && parsed > 0) return parsed;
	}

	// detect max size using binary search
	const maxSize = findFirstPositive((x) => {
		try {
			new ArrayBuffer(Number(x));
			return 0; // false = can allocate
		} catch {
			return 1; // true = cannot allocate
		}
	});

	const result = Number(maxSize);
	localStorage.setItem("maxArrayBufferSize", result.toString());
	log(["converters"], `detected max ArrayBuffer size: ${result} bytes`);

	return result;
};

export const MAX_ARRAY_BUFFER_SIZE = getMaxArrayBufferSize();
