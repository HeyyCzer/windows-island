import type { SettingDef } from "../../core/settings";
import { soundVolume } from "../../settings/components/SoundVolume";

/** Read by the backend, which plays the sound when the time is up. */
export const timerSound: SettingDef = {
	key: "timer.sound",
	label: "timer.sound.label",
	description: "timer.sound.desc",
	default: true,
};

/** How loud `timerSound` plays; also read by the backend. */
export const timerSoundVolume = soundVolume("timer.soundVolume", "timer.sound.label");
