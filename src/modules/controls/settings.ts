import type { SettingDef } from "../../core/settings";

/** What the panel shows. Also read by the backend (`src-tauri/src/providers/controls/mod.rs`). */
export const controlsSettings = {
	bluetooth: {
		key: "controls.bluetooth",
		label: "controls.bluetooth.title",
		description: "controls.bluetooth.desc",
		default: true,
	},
	brightness: {
		key: "controls.brightness",
		label: "controls.brightness.title",
		description: "controls.brightness.desc",
		default: true,
	},
	/** Left out of the settings on a PC without one. */
	battery: {
		key: "controls.battery",
		label: "controls.battery.title",
		description: "controls.battery.desc",
		default: true,
	},
	/** One slider for every display. */
	linkDisplays: {
		key: "controls.linkDisplays",
		label: "controls.linkDisplays.label",
		description: "controls.linkDisplays.desc",
		default: false,
	},
} satisfies Record<string, SettingDef>;
