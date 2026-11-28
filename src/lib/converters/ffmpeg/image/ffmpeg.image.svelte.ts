import { m } from "#lib/paraglide/messages";
import { VertFile } from "#lib/types";
import type {
	ConversionSettings,
	SettingCategories,
} from "#lib/types/conversion-settings";
import { detectImageAnimation } from "#lib/util/parse/image-animation";
import type { FFmpeg } from "@ffmpeg/ffmpeg";
import { FormatInfo, formatDuration } from "../../converter.svelte";
import { BaseFFmpegConverter } from "../ffmpeg.base.svelte";
import {
	animatedImageFormats,
	isAnimatedMagickFormat,
	type AnimatedMagickFormat,
} from "../ffmpeg.codecs";
import { parseFps, probeImageStream } from "../ffmpeg.probe";
import { processAnimation } from "./magick.animated";

const normalize = (format: string) => format.replace(/^\./, "").toLowerCase();

export class FFmpegImageConverter extends BaseFFmpegConverter {
	public name = "ffmpeg-image";
	public supportedFormats = animatedImageFormats.map(
		(format) => new FormatInfo(format, true, true),
	);

	public async getAvailableSettings(): Promise<SettingCategories> {
		return {
			Image: [
				{
					key: "fps",
					label: m[
						"convert.settings.image.animation_frame_rate.label"
					](),
					type: "text",
					default: "",
					placeholder:
						m[
							"convert.settings.image.animation_frame_rate.placeholder"
						](),
				},
				{
					key: "resolution",
					label: m["convert.settings.image.resolution.label"](),
					type: "text",
					default: "",
					placeholder:
						m["convert.settings.image.resolution.placeholder"](),
				},
			],
		};
	}

	public async convert(
		input: VertFile,
		to: string,
		settings: ConversionSettings,
	): Promise<VertFile> {
		if (!to.startsWith(".")) to = `.${to}`;
		if (
			!this.supportedFormats.some((format) => format.name === to) ||
			!this.supportedFormats.some((format) => format.name === input.from)
		)
			throw new Error(m["convert.errors.cant_convert"]());
		this.trackConversion(input);
		this.log(`converting ${input.name} (${input.id}) to ${to}`);
		const startedAt = performance.now();

		const conversionSettings = {
			...(await this.getDefaultSettings(input)),
			...settings,
		};

		await this.ensureCore();

		this.throwIfCancelled(input);

		let conversionError: string | null = null;
		const ffmpeg = await this.setupFFmpeg(input);

		const errorListener = (l: { message: string }) => {
			const msg = l.message;
			if (
				msg.includes("Error initializing output stream") ||
				msg.includes("Error while opening encoder") ||
				msg.includes("Error while opening decoder") ||
				msg.includes("Conversion failed!") ||
				(msg.includes("Error") && msg.includes("stream"))
			) {
				if (!conversionError) conversionError = msg;
			}
		};
		ffmpeg.on("log", errorListener);

		const logListener = (l: { message: string }) => this.log(l.message);
		ffmpeg.on("log", logListener);

		try {
			const fromFormat = normalize(input.from);
			const toFormat = normalize(to);
			const animationTarget = isAnimatedMagickFormat(toFormat)
				? toFormat
				: null;
			const ffmpegTarget = animationTarget ? ".webp" : to;
			const animatedWebP =
				fromFormat === "webp" &&
				(input.isAnimatedImage ||
					(await detectImageAnimation(input.file, "webp")) === true);
			const duration =
				isAnimatedMagickFormat(fromFormat) || animatedWebP
					? await this.writeAnimationFrames(ffmpeg, input, fromFormat)
					: undefined;

			const source =
				duration === undefined ? "input" + input.from : "frames.txt";
			if (duration === undefined) {
				await ffmpeg.writeFile(
					source,
					new Uint8Array(await input.file.arrayBuffer()),
				);
			}

			const command = await this.buildImageCommand(
				ffmpeg,
				source,
				ffmpegTarget,
				conversionSettings,
				duration,
			);
			this.log(`FFmpeg command: ${command.join(" ")}`);
			const exitCode = await ffmpeg.exec(command);
			this.log("executed ffmpeg command");

			if (conversionError) throw new Error(conversionError);
			if (exitCode !== 0)
				throw new Error(`FFmpeg exited with code ${exitCode}`);

			let output = await ffmpeg.readFile("output" + ffmpegTarget);
			if (typeof output === "string" || output.length === 0)
				throw new Error("empty file returned");
			if (animationTarget) {
				output = await processAnimation({
					operation: "encode",
					data: output,
					format: animationTarget,
				});
				this.throwIfCancelled(input);
			}

			const outputFileName =
				input.name.split(".").slice(0, -1).join(".") + to;
			const outBuf = new Uint8Array(output).buffer;
			this.log(
				`converted ${input.name} (${input.id}) to ${to} in ${formatDuration(performance.now() - startedAt)}`,
			);
			return new VertFile(new File([outBuf], outputFileName), to);
		} finally {
			this.clearTrackedConversion(input);
			this.clearCancel(input);
			ffmpeg.off("log", errorListener);
			ffmpeg.off("log", logListener);
			this.activeConversions.delete(input.id);
			ffmpeg.terminate();
		}
	}

	private async buildImageCommand(
		ffmpeg: FFmpeg,
		source: string,
		to: string,
		settings: ConversionSettings,
		duration?: number,
	): Promise<string[]> {
		const timed = duration !== undefined;
		const args = [
			"-y",
			"-hide_banner",
			"-filter_threads",
			"1",
			"-filter_complex_threads",
			"1",
		];
		if (timed) args.push("-f", "concat", "-safe", "0", "-threads", "1");
		args.push("-i", source, "-an");

		const filters: string[] = [];
		const [width, height] = String(settings.resolution ?? "")
			.split("x")
			.map(Number);
		if (
			Number.isInteger(width) &&
			Number.isInteger(height) &&
			width > 0 &&
			height > 0
		)
			filters.push(`scale=${width}:${height}:flags=lanczos`);

		const fps = Number(settings.fps);
		if (Number.isFinite(fps) && fps > 0) {
			filters.push(`fps=${fps}`);
		} else if (to === ".gif") {
			const stream = timed
				? undefined
				: await probeImageStream(ffmpeg, source);
			const sourceFps =
				parseFps(stream?.r_frame_rate ?? "") || (timed ? 15 : 24);
			filters.push(`fps=${Math.min(sourceFps, 24)}`);
		}

		if (to === ".gif") {
			args.push(
				"-filter_complex",
				`${filters.join(",")},split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse=alpha_threshold=128`,
				"-loop",
				"0",
			);
		} else {
			if (filters.length) args.push("-vf", filters.join(","));
			if (to === ".apng")
				args.push("-c:v", "apng", "-pix_fmt", "rgba", "-plays", "0");
			else
				args.push(
					"-c:v",
					"libwebp_anim",
					"-lossless",
					"1",
					"-pix_fmt",
					"bgra",
					"-loop",
					"0",
				);
			if (timed || filters.some((filter) => filter.startsWith("fps=")))
				args.push("-fps_mode", "vfr");
		}

		if (timed) args.push("-threads", "1", "-t", String(duration));
		args.push("output" + to);
		return args;
	}

	private async writeAnimationFrames(
		ffmpeg: FFmpeg,
		input: VertFile,
		format: AnimatedMagickFormat | "webp",
	): Promise<number | undefined> {
		const frames = await processAnimation({
			operation: "decode",
			file: input.file,
			format,
		});
		if (!frames.length) {
			if (format === "webp") return undefined;
			throw new Error("No animation frames found");
		}

		const manifest: string[] = [];
		let duration = 0;
		let file = "";
		for (const [index, frame] of frames.entries()) {
			this.throwIfCancelled(input);

			const name = `frame${index + 1}.png`;
			await ffmpeg.writeFile(name, frame.png);
			file = `file '${name}'\noption framerate 1000`;

			const seconds = Math.max(frame.duration, 1) / 1000;
			manifest.push(`${file}\nduration ${seconds.toFixed(6)}`);
			duration += seconds;
		}

		manifest.push(`${file}\nduration 0`);
		await ffmpeg.writeFile("frames.txt", manifest.join("\n") + "\n");
		this.log(`decoded ${input.from} into ${frames.length} frames`);

		return Number(duration.toFixed(6));
	}
}
