import type { FFmpeg } from "@ffmpeg/ffmpeg";

export interface AudioStreamProbe {
	index: number;
	// ffprobe omits this when the container tag maps to no known codec
	codec_name?: string;
	// fourcc from the container (e.g. `apac` for `apple_apac`)
	codec_tag_string?: string;
}

interface StreamsResponse<T> {
	streams?: T[];
}

// converter/job.rs `parse_fps`
// parse fps which could be "30", "29.97" or "30000/1001"
export const parseFps = (value: string): number | null => {
	const trimmed = value.trim();
	if (!trimmed) return null;

	const [numerator, denominator] = trimmed.split("/");
	const num = Number(numerator);
	if (!Number.isFinite(num)) return null;

	if (denominator === undefined) return Math.round(num);

	const den = Number(denominator);
	if (!Number.isFinite(den) || den === 0) return null;
	return Math.round(num / den);
};

// converter/job.rs `run_ffprobe` + `validate_ffprobe_output`
const readJson = async <T>(
	ffmpeg: FFmpeg,
	inputArgs: string[],
	entries: string,
	selectStream: "v" | "a",
	path: string,
	probeFile: string,
): Promise<StreamsResponse<T> | null> => {
	const args = [
		"-v",
		"error",
		...inputArgs,
		"-select_streams",
		selectStream,
		"-show_entries",
		entries,
		"-of",
		"json",
		path,
		"-o",
		probeFile,
	];

	try {
		// ffprobe in ffmpeg-wasm always returns -1 even on success, so rely on the JSON output instead of the return code
		await ffmpeg.ffprobe(args);

		const raw = (await ffmpeg.readFile(probeFile, "utf8")) as string;
		if (!raw.trim()) return null;
		return JSON.parse(raw) as StreamsResponse<T>;
	} catch {
		return null;
	} finally {
		await ffmpeg.deleteFile(probeFile).catch(() => {});
	}
};

export async function probeImageStream(ffmpeg: FFmpeg, path: string) {
	const probe = await readJson<{ r_frame_rate?: string }>(
		ffmpeg,
		[],
		"stream=r_frame_rate",
		"v",
		path,
		"probe-image.json",
	);
	return probe?.streams?.[0];
}

// converter/job.rs `Job::audio_streams_probe`
export const probeAudioStreams = async (
	ffmpeg: FFmpeg,
	path: string,
	inputArgs: string[] = [],
): Promise<AudioStreamProbe[]> => {
	const probe = await readJson<AudioStreamProbe>(
		ffmpeg,
		inputArgs,
		"stream=index,codec_name,codec_tag_string",
		"a",
		path,
		"probe-a.json",
	);
	return probe?.streams ?? [];
};
