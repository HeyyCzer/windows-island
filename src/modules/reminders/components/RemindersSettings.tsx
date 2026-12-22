import { Divider, Row } from "../../../components/ui/card";
import { Select } from "../../../components/ui/form";
import { providerAction } from "../../../core/bridge";
import { useT } from "../../../core/i18n";
import { setSetting, useSetting } from "../../../core/settings";
import { SoundVolume } from "../../../settings/components/SoundVolume";
import { Toggle } from "../../../settings/components/Toggle";
import { REMINDERS_PROVIDER } from "../reminders";
import { reminderSnooze, reminderSound, reminderSoundVolume } from "../settings";

const SNOOZES = [5, 10, 15, 30, 60];

/** How long Snooze waits, and the sound. */
export function RemindersSettings() {
	const t = useT();
	const snooze = useSetting(reminderSnooze);
	const sound = useSetting(reminderSound);
	// A saved value that isn't one of the presets still shows.
	const options = SNOOZES.includes(snooze) ? SNOOZES : [...SNOOZES, snooze].sort((a, b) => a - b);
	return (
		<>
			<Row label={t("reminders.snooze.label")} desc={t("reminders.snooze.desc")}>
				<Select<number>
					value={snooze}
					aria-label={t("reminders.snooze.label")}
					onChange={(v) => setSetting(reminderSnooze, v)}
					options={options.map((n) => ({ value: n, label: t("reminders.minutes", { n }) }))}
				/>
			</Row>
			<Divider />
			<Row label={t("reminders.sound.label")} desc={t("reminders.sound.desc")}>
				<div className="flex flex-none items-center gap-3">
					<SoundVolume
						def={reminderSoundVolume}
						onPreview={(volume) => providerAction(REMINDERS_PROVIDER, "chime", { volume })}
					/>
					<Toggle checked={sound} onChange={(v) => setSetting(reminderSound, v)} />
				</div>
			</Row>
		</>
	);
}
