import type { SettingDef } from "../../core/settings";

export const callSettings = {
	peekOnStart: {
		key: "calls.peekOnStart",
		label: "calls.peekOnStart.label",
		description: "calls.peekOnStart.desc",
		default: false,
	},
} satisfies Record<string, SettingDef>;

/**
 * Apps (lowercase exe names) that never show up as a call. Also read by the
 * backend (`src-tauri/src/providers/calls/mod.rs`).
 */
export const ignoredApps = {
	key: "calls.ignored",
	label: "calls.ignored.title",
	default: [],
} satisfies SettingDef<string[]>;
