import { CardGroup } from "../../../components/ui/card";
import { useT } from "../../../core/i18n";
import { readSetting, type SettingDef, useSettings } from "../../../core/settings";
import { ToggleRow } from "../../../settings/components/Toggle";
import { musicSettings } from "../settings";
import { LyricsSettings } from "./LyricsSettings";
import { SpotifySettings } from "./SpotifySettings";

/** Every setting of the module, in groups: what the island shows, the lyrics with their options, the Spotify account. */
export function MusicSettings() {
	const t = useT();
	const values = useSettings();
	const toggle = (def: SettingDef<boolean>) => <ToggleRow def={def} value={readSetting(values, def)} />;
	return (
		<>
			<CardGroup title={t("music.group.island")}>
				{toggle(musicSettings.visualizer)}
				{toggle(musicSettings.video)}
				{toggle(musicSettings.autoExpand)}
			</CardGroup>
			<CardGroup title={t("music.group.lyrics")}>
				{toggle(musicSettings.lyrics)}
				{readSetting(values, musicSettings.lyrics) && <LyricsSettings />}
			</CardGroup>
			<CardGroup title={t("music.group.account")}>
				<SpotifySettings />
			</CardGroup>
		</>
	);
}
