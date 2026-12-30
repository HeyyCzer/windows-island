import { type SettingDef, useSetting } from "../../core/settings";
import { soundVolume } from "../../settings/components/SoundVolume";
import { MINUTE } from "../timer/countdown";

/** The backend reads all of these too (`providers/focus.rs`), with the same defaults. */
export const focusMinutes: SettingDef<number> = {
	key: "focus.minutes",
	label: "focus.minutes.label",
	description: "focus.minutes.desc",
	default: 25,
};

export const breakMinutes: SettingDef<number> = {
	key: "focus.breakMinutes",
	label: "focus.breakMinutes.label",
	description: "focus.breakMinutes.desc",
	default: 5,
};

export const holdNotifications: SettingDef = {
	key: "focus.holdNotifications",
	label: "focus.hold.label",
	description: "focus.hold.desc",
	default: true,
};

export const focusSound: SettingDef = {
	key: "focus.sound",
	label: "focus.sound.label",
	description: "focus.sound.desc",
	default: true,
};

export const focusSoundVolume = soundVolume("focus.soundVolume", "focus.sound.label");

/** The lengths a session and a break start with (ms). */
export function useFocusLengths() {
	return { focusMs: useSetting(focusMinutes) * MINUTE, breakMs: useSetting(breakMinutes) * MINUTE };
}
