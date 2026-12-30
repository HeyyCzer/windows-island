import { Row } from "../../../components/ui/card";
import { providerAction } from "../../../core/bridge";
import { useT } from "../../../core/i18n";
import { type SettingDef, setSetting, useSetting } from "../../../core/settings";
import { SoundVolume } from "../../../settings/components/SoundVolume";
import { Toggle } from "../../../settings/components/Toggle";

/** A sound's switch and volume; the preview plays through the provider's "chime". */
export function SoundRow({
	provider,
	sound,
	volume,
}: {
	provider: string;
	sound: SettingDef;
	volume: SettingDef<number>;
}) {
	const t = useT();
	const on = useSetting(sound);
	return (
		<Row label={t(sound.label)} desc={sound.description && t(sound.description)}>
			<div className="flex flex-none items-center gap-3">
				<SoundVolume def={volume} onPreview={(v) => providerAction(provider, "chime", { volume: v })} />
				<Toggle checked={on} onChange={(v) => setSetting(sound, v)} />
			</div>
		</Row>
	);
}
