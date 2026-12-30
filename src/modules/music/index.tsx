import { MusicIcon } from "lucide-react";
/**
 * Music module — Spotify and any other player exposed through the Windows
 * media controls (browsers, Apple Music, VLC…). Everything music-related lives
 * in this folder; its backend counterpart is `src-tauri/src/providers/music/`.
 */
import { usePixelStyle } from "../../core/appearance";
import { useSetting } from "../../core/settings";
import type { IslandModule, ModuleView } from "../../core/types";
import { Artwork } from "./components/Artwork";
import { MusicAlert } from "./components/MusicAlert";
import { MusicCompactLeft, MusicCompactRight } from "./components/MusicCompact";
import { MusicPanel } from "./components/MusicPanel";
import { MusicSettings } from "./components/MusicSettings";
import { useAccentColor } from "./hooks/useAccentColor";
import { useLyrics } from "./hooks/useLyrics";
import { useMusic } from "./hooks/useMusic";
import { lyricsPlace, musicSettings } from "./settings";

/** Sizes of the pill, the new-track alert and the panel (px). */
const SIZES = {
	compact: { width: 340 },
	alert: { width: 360, height: 58 },
	expanded: { width: 560, height: 176 },
};
/** Roomier in the Pixel style, where the cover and the letters need whole pixels to read well. */
const PIXEL_SIZES = {
	compact: { width: 400, height: 52 },
	alert: { width: 440, height: 80 },
	expanded: { width: 640, height: 232 },
};

export const musicModule: IslandModule = {
	id: "music",
	title: "music.title",
	settingsIcon: <MusicIcon size={15} />,
	settings: Object.values(musicSettings),
	SettingsSection: MusicSettings,
	settingsSectionCards: true,
	useView(): ModuleView {
		const { music, active } = useMusic();
		const sizes = usePixelStyle() ? PIXEL_SIZES : SIZES;
		const accent = useAccentColor(music?.thumbnail);
		const autoExpand = useSetting(musicSettings.autoExpand);
		const showVisualizer = useSetting(musicSettings.visualizer);
		const lines = useLyrics(music, useSetting(musicSettings.lyrics));
		const place = useSetting(lyricsPlace);

		return {
			active,
			priority: music?.playing ? 50 : 10,
			icon: <Artwork src={music?.thumbnail} size={22} radius={11} />,
			compact: music && {
				left: <MusicCompactLeft music={music} lines={place === "expanded" ? null : lines} />,
				right: <MusicCompactRight music={music} accent={accent} showVisualizer={showVisualizer} />,
				...sizes.compact,
			},
			// A new track peeks as a one-line alert; hovering the island still opens the full player.
			alert: music?.available
				? {
						content: <MusicAlert music={music} accent={accent} showVisualizer={showVisualizer} />,
						...sizes.alert,
						opensOnHover: true,
					}
				: undefined,
			expanded: (
				<MusicPanel
					music={music}
					accent={accent}
					showVisualizer={showVisualizer}
					lines={place === "compact" ? null : lines}
				/>
			),
			expandedSize: sizes.expanded,
			activityKey: autoExpand && music?.playing ? `${music.title}|${music.artist}` : undefined,
		};
	},
};
