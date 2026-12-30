/**
 * Focus — stretches of work with breaks in between. While a session runs,
 * nothing opens the island by itself and new Windows notifications wait
 * (`holding`, see `useIslandController`); the alert at the end says how many.
 * Backend: `src-tauri/src/providers/focus.rs`.
 */
import { TargetIcon } from "lucide-react";
import { useProvider } from "../../core/bridge";
import type { IslandModule, ModuleView } from "../../core/types";
import { countdownCompact } from "../timer/components/Compact";
import { PANEL_SIZE } from "../timer/components/PanelLayout";
import { Ring } from "../timer/components/Ring";
import { FocusAlert } from "./components/FocusAlert";
import { FocusPanel } from "./components/FocusPanel";
import { FocusSettings } from "./components/FocusSettings";
import { PhaseIcon } from "./components/PhaseIcon";
import { holdNotifications } from "./settings";
import { FOCUS_IDLE, FOCUS_PROVIDER, FOCUS_SHORTCUT, type FocusState, PHASE_COLORS } from "./types";

/** Just under playing music, which it leaves in place as a bubble: a session lasts long and needs no watching. */
const PRIORITY: Record<FocusState["status"], number> = { idle: 0, running: 48, paused: 19, done: 84 };

export const focusModule: IslandModule = {
	id: "focus",
	title: "focus.title",
	settingsIcon: <TargetIcon size={15} />,
	settings: [holdNotifications],
	SettingsSection: FocusSettings,
	shortcuts: [FOCUS_SHORTCUT],
	useView(): ModuleView {
		const state = useProvider<FocusState>(FOCUS_PROVIDER) ?? FOCUS_IDLE;
		const { color } = PHASE_COLORS[state.phase];
		const counting = state.status === "running" || state.status === "paused";
		const done = state.status === "done";

		return {
			active: counting || done,
			priority: PRIORITY[state.status],
			accent: counting || done ? color : PHASE_COLORS.focus.color,
			icon: counting ? <Ring countdown={state} color={color} size={17} stroke={2.5} /> : <TargetIcon size={15} />,
			compact: countdownCompact(state, color, <PhaseIcon phase={state.phase} size={11} strokeWidth={2.6} />),
			expanded: <FocusPanel state={state} />,
			expandedSize: PANEL_SIZE,
			alert: done ? { content: <FocusAlert state={state} />, width: 470 } : undefined,
			activityKey: done ? `done:${state.phase}` : undefined,
			attention: done,
			forceExpanded: done,
			requested: done,
		};
	},
};
