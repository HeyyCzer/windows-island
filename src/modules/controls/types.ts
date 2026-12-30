/** Mirrors `ControlsState` in `src-tauri/src/providers/controls/mod.rs`. */
export interface ControlsState {
	/** `null` until first read: nothing is read while the panel is closed. */
	bluetooth: BluetoothState | null;
	displays: Display[] | null;
	/** `null` on a desktop, too. */
	battery: Battery | null;
}

/** Mirrors `Battery` in `src-tauri/src/providers/activities/battery.rs`. */
export interface Battery {
	/** Percent. */
	percent: number;
	onAc: boolean;
	/** Plugged in and filling up: a full or capped battery isn't. */
	charging: boolean;
	/** Until it runs out, when on battery and Windows has an estimate. */
	minutesLeft: number | null;
}

export interface BluetoothState {
	available: boolean;
	on: boolean;
	/** Paired; the connected ones first. */
	devices: BluetoothDevice[];
	searching: boolean;
	/** Ready to pair, while searching. */
	found: { id: string; name: string }[];
	/** The PIN of the pairing in progress. */
	pairing: { id: string; pin: string; confirm: boolean } | null;
}

export interface BluetoothDevice {
	id: string;
	name: string;
	kind: "audio" | "phone" | "computer" | "input" | "other";
	connected: boolean;
	/** Percent, when connected and it tells. */
	battery: number | null;
}

export interface Display {
	id: string;
	/** The monitor's model, when it tells. */
	name: string | null;
	/** A laptop's own screen. */
	builtIn: boolean;
	/** Percent. */
	level: number;
}

export const CONTROLS_PROVIDER = "controls";
export const CONTROLS_BLUE = "#0A84FF";
const GREEN = "#30D158";
const ORANGE = "#FF9F0A";
const RED = "#FF453A";

/** Green while plugged in; orange and red at the levels the island warns about. */
export function batteryColor({ percent, onAc }: Battery): string {
	if (onAc) return GREEN;
	if (percent <= 10) return RED;
	return percent <= 20 ? ORANGE : "#FFFFFF";
}

/** Displays by name; same-model monitors are told apart by a number. */
export function displayNames(displays: Display[], builtIn: string, monitor: string): string[] {
	const names = displays.map((d) => (d.builtIn ? builtIn : (d.name ?? monitor)));
	return names.map((name, i) =>
		names.filter((n) => n === name).length > 1
			? `${name} ${names.slice(0, i + 1).filter((n) => n === name).length}`
			: name,
	);
}
