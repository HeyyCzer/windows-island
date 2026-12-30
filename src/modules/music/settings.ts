import type { SettingDef } from "../../core/settings";

export const musicSettings = {
	autoExpand: {
		key: "music.autoExpand.label",
		label: "music.autoExpand.label",
		description: "music.autoExpand.desc",
		default: false,
	},
	visualizer: {
		key: "music.visualizer.label",
		label: "music.visualizer.label",
		description: "music.visualizer.desc",
		default: true,
	},
	// Off by default: it sends the track's title, artist and album to LRCLIB.
	lyrics: {
		key: "music.lyrics",
		label: "music.lyrics.label",
		description: "music.lyrics.desc",
		default: false,
	},
	// Read by the backend too (`smtc.rs`): off means no YouTube lookups at all.
	video: {
		key: "music.video.label",
		label: "music.video.label",
		description: "music.video.desc",
		default: false,
	},
} satisfies Record<string, SettingDef>;

/** Where the lyric line shows: the resting pill, the open player, or both. */
export type LyricsPlace = "both" | "compact" | "expanded";

/** Options of the synced lyrics, shown while they are on (`LyricsSettings.tsx`). */
export const lyricsPlace: SettingDef<LyricsPlace> = {
	key: "music.lyrics.place",
	label: "music.lyrics.place.label",
	description: "music.lyrics.place.desc",
	default: "both",
};

/** Shows a line that doesn't fit in parts, one after the other; off cuts it with an ellipsis. */
export const lyricsSplit: SettingDef<boolean> = {
	key: "music.lyrics.split",
	label: "music.lyrics.split.label",
	description: "music.lyrics.split.desc",
	default: true,
};

/** How much earlier the lines show, in ms; negative is later. */
export const lyricsOffset: SettingDef<number> = {
	key: "music.lyrics.offsetMs",
	label: "music.lyrics.offset.label",
	description: "music.lyrics.offset.desc",
	default: 0,
};

/**
 * How far off the track's length (s) the lyrics found may be. The default is
 * the same recording; more accepts another edit of it, which can drift.
 */
export const lyricsMaxGap: SettingDef<number> = {
	key: "music.lyrics.maxGapS",
	label: "music.lyrics.maxGap.label",
	description: "music.lyrics.maxGap.desc",
	default: 3,
};
