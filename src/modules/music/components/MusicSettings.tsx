import { Card } from "../../../components/ui/card";
import { useSetting } from "../../../core/settings";
import { musicSettings } from "../settings";
import { LyricsSettings } from "./LyricsSettings";
import { SpotifySettings } from "./SpotifySettings";

/** Below the module's switches: the lyrics' options while they are on, and the Spotify account. */
export function MusicSettings() {
	const lyrics = useSetting(musicSettings.lyrics);
	return (
		<>
			{lyrics && (
				<Card>
					<LyricsSettings />
				</Card>
			)}
			<Card>
				<SpotifySettings />
			</Card>
		</>
	);
}
