import type { Battery, ControlsState } from "../../modules/controls/types";
import { defineMock, provider } from "./kit";

const state = provider<ControlsState>("controls", {
	bluetooth: {
		available: true,
		on: true,
		devices: [
			{ id: "buds", name: "Galaxy Buds", kind: "audio", connected: true, battery: 80 },
			{ id: "speaker", name: "JBL Flip", kind: "audio", connected: false, battery: null },
			{ id: "pad", name: "Wireless Controller", kind: "input", connected: false, battery: null },
		],
		searching: false,
		found: [],
		pairing: null,
	},
	displays: [
		{ id: "1", name: "LG ULTRAGEAR", builtIn: false, level: 55 },
		{ id: "2", name: "LG ULTRAGEAR", builtIn: false, level: 100 },
	],
	battery: { percent: 64, onAc: false, charging: false, minutesLeft: 130 },
});

const setBattery = (patch: Partial<Battery>) =>
	state.set((s) => ({ ...s, battery: s.battery && { ...s.battery, ...patch } }));
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const bluetooth = (patch: Partial<NonNullable<ControlsState["bluetooth"]>>) =>
	state.set((s) => ({ ...s, bluetooth: s.bluetooth && { ...s.bluetooth, ...patch } }));

let answerPin: ((on: boolean) => void) | undefined;

export const controls = defineMock({
	label: "Quick controls",
	start: state.publish,
	controls: [
		{
			kind: "toggle",
			label: "Laptop battery",
			value: () => !!state.get().battery,
			set: (on) =>
				state.set((s) => ({
					...s,
					battery: on ? { percent: 64, onAc: false, charging: false, minutesLeft: 130 } : null,
				})),
		},
		{
			kind: "toggle",
			label: "Charging",
			value: () => !!state.get().battery?.charging,
			set: (on) => setBattery({ onAc: on, charging: on, minutesLeft: on ? null : 130 }),
		},
		{
			kind: "range",
			label: "Battery %",
			min: 0,
			max: 100,
			value: () => state.get().battery?.percent ?? 0,
			set: (percent) => setBattery({ percent }),
		},
	],
	actions: {
		controls: {
			watch: () => undefined,
			openSettings: () => undefined,
			brightness: (p) => {
				const { id, level } = p as { id: string; level: number };
				state.set((s) => ({
					...s,
					displays: s.displays?.map((d) => (d.id === id ? { ...d, level } : d)) ?? null,
				}));
			},
			bluetoothRadio: (p) => bluetooth({ on: (p as { on: boolean }).on }),
			bluetoothConnect: async (p) => {
				const { id, on } = p as { id: string; on: boolean };
				await wait(900);
				if (id === "speaker") throw "unreachable";
				bluetooth({
					devices: state.get().bluetooth?.devices.map((d) => (d.id === id ? { ...d, connected: on } : d)) ?? [],
				});
			},
			bluetoothSearch: (p) => {
				const { on } = p as { on: boolean };
				bluetooth({ searching: on, found: [] });
				if (on) setTimeout(() => bluetooth({ found: [{ id: "phone", name: "Pixel 11" }] }), 600);
			},
			bluetoothPair: async (p) => {
				const { id } = p as { id: string };
				bluetooth({ pairing: { id, pin: "482913", confirm: true } });
				const same = await new Promise<boolean>((resolve) => {
					answerPin = resolve;
				});
				bluetooth({ pairing: null });
				if (!same) throw "cancelled";
				bluetooth({
					found: [],
					devices: [
						...(state.get().bluetooth?.devices ?? []),
						{ id, name: "Pixel 11", kind: "phone", connected: true, battery: null },
					],
				});
			},
			bluetoothPin: (p) => answerPin?.((p as { on: boolean }).on),
		},
	},
});
