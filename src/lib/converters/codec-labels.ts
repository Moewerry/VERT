// aliases -> canonical codec name
const codecAliases: Record<string, string> = {
	webp_anim: "webp",
	mp3lame: "mp3",
	shine: "mp3",
};

// canonical codec name -> friendly label
const codecLabels: Record<string, string> = {
	apng: "APNG",
	webp: "WebP",
	gif: "GIF",

	// audio
	aac: "AAC",
	mp3: "MP3",
	mp2: "MP2",
	ac3: "AC-3 (Dolby Digital)",
	eac3: "E-AC-3 (Dolby Digital Plus)",
	dts: "DTS",
	opus: "Opus",
	vorbis: "Vorbis",
	flac: "FLAC",
	alac: "ALAC",
	wmav2: "Windows Media Audio 8",
};

const pcmPattern = /^pcm[-_]([usf])(\d+)([bl]e)?$/;
const canonicalPcm = (match: RegExpExecArray): string => {
	const [, type, bits, endian] = match;
	return `pcm_${type}${bits}${endian === "be" ? "be" : "le"}`;
};

const normalize = (codec: string) =>
	codec.toLowerCase().replace(/^lib/, "").trim();

// canonical name for a codec (e.g. "libmp3lame" -> "mp3")
export const canonicalCodecName = (codec: string): string => {
	const value = normalize(codec);

	const pcm = pcmPattern.exec(value);
	if (pcm) return canonicalPcm(pcm);

	return codecAliases[value] ?? value;
};

// friendly label for a codec name (e.g. "libmp3lame" -> "MP3")
// falls back to the original name for unknown codecs
export const codecLabel = (codec: string): string => {
	const canonical = canonicalCodecName(codec);
	return codecLabels[canonical] ?? codec;
};
