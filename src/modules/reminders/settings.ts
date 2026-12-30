import type { SettingDef } from "../../core/settings";
import { soundVolume } from "../../settings/components/SoundVolume";

/** Minutes a reminder waits after "Snooze". */
export const reminderSnooze: SettingDef<number> = {
	key: "reminders.snoozeMinutes",
	label: "reminders.snooze.label",
	description: "reminders.snooze.desc",
	default: 10,
};

/** Played by the backend, so it's heard with the island hidden too. */
export const reminderSound: SettingDef = {
	key: "reminders.sound",
	label: "reminders.sound.label",
	description: "reminders.sound.desc",
	default: true,
};

/** How loud `reminderSound` plays; also read by the backend. */
export const reminderSoundVolume = soundVolume("reminders.soundVolume", "reminders.sound.label");
