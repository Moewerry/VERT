// prettier-ignore
export const animatedMagickFormats = ["avif", "jxl"] as const;
export type AnimatedMagickFormat = (typeof animatedMagickFormats)[number];
export const animatedImageFormats = [
	"gif",
	"webp",
	"apng",
	...animatedMagickFormats,
];

export const isAnimatedMagickFormat = (
	format: string,
): format is AnimatedMagickFormat =>
	animatedMagickFormats.some((candidate) => candidate === format);

export const getAudioCodec = (ext: string, isAlac = false): string => {
	switch (ext) {
		// audio
		case ".mp3":
			return "libmp3lame";
		case ".flac":
			return "flac";
		case ".wav":
			return "pcm_s16le";
		case ".ogg":
		case ".oga":
			return "libvorbis";
		case ".opus":
			return "libopus";
		case ".aac":
			return "aac";
		case ".m4a":
			return isAlac ? "alac" : "aac";
		case ".alac":
			return "alac";
		case ".wma":
			return "wmav2";

		case ".aiff":
		case ".aifc":
		case ".aif":
			return "pcm_s16be";
		case ".au":
			return "pcm_mulaw";
		case ".m4b":
			return "aac";
		case ".voc":
			return "pcm_u8";
		case ".tta":
			return "tta";

		default:
			return "copy";
	}
};
