import type { ConverterCategory } from "#lib/converters";
import {
	ArchiveIcon,
	AudioLinesIcon,
	BookTextIcon,
	FileQuestionMarkIcon,
	ImageIcon,
} from "@lucide/svelte";

export const fileTypeAppearance = {
	image: { icon: ImageIcon, accent: "var(--accent)" },
	audio: { icon: AudioLinesIcon, accent: "#ffab8e" },
	doc: { icon: BookTextIcon, accent: "#b8d9fb" },
	archive: { icon: ArchiveIcon, accent: "var(--accent-pink)" },
	unknown: { icon: FileQuestionMarkIcon, accent: "var(--accent-pink)" },
} satisfies Record<
	ConverterCategory,
	{ icon: typeof ImageIcon; accent: string }
>;
