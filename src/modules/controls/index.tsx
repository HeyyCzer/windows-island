/**
 * Quick controls — Bluetooth devices, the brightness of every display and a
 * laptop's battery, without opening Windows' settings.
 * Backend: `src-tauri/src/providers/controls/`.
 */
import { SlidersHorizontalIcon } from "lucide-react";
import { useProvider } from "../../core/bridge";
import { useSetting } from "../../core/settings";
import type { IslandModule, ModuleView } from "../../core/types";
import { ACTIVITIES_PROVIDER, type ActivitiesState } from "../activities/types";
import { ControlsPanel } from "./components/ControlsPanel";
import { controlsSettings } from "./settings";
import { controlsPage } from "./store";
import { CONTROLS_BLUE, CONTROLS_PROVIDER, type ControlsState } from "./types";

const TILE = 60;
/** A brightness slider or the battery. */
const ROW = 34;
const GAP = 10;
const LIST_PAGE = 250;

export const controlsModule: IslandModule = {
	id: "controls",
	title: "controls.title",
	settingsIcon: <SlidersHorizontalIcon size={14} />,
	settings: Object.values(controlsSettings),
	useHiddenSettings() {
		const state = useProvider<ActivitiesState>(ACTIVITIES_PROVIDER);
		return state?.hasBattery === false ? [controlsSettings.battery.key] : [];
	},
	useView(): ModuleView {
		const state = useProvider<ControlsState>(CONTROLS_PROVIDER);
		const page = controlsPage.use();
		const bluetooth = useSetting(controlsSettings.bluetooth);
		const brightness = useSetting(controlsSettings.brightness);
		const battery = useSetting(controlsSettings.battery) && !!state?.battery;
		const linked = useSetting(controlsSettings.linkDisplays);

		// A page whose control was turned off in the settings goes back home.
		const shown = page === "bluetooth" && bluetooth ? page : "home";
		const tile = bluetooth ? TILE : 0;
		const count = state?.displays?.length ?? 1;
		const sliders = brightness ? (linked ? 1 : Math.max(1, count)) : 0;
		const rows = (sliders + (battery ? 1 : 0)) * ROW;
		const home = tile + rows + (tile && rows ? GAP : 0) || TILE;

		return {
			active: false,
			priority: 0,
			hidden: !bluetooth && !brightness && !battery,
			accent: CONTROLS_BLUE,
			icon: <SlidersHorizontalIcon size={14} color={CONTROLS_BLUE} />,
			expanded: <ControlsPanel state={state} page={shown} />,
			expandedSize: { width: 560, height: 40 + (shown === "home" ? home : LIST_PAGE - 40) },
		};
	},
};
