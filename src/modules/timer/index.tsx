/**
 * Timer — a kitchen timer: pick a length, see the time left in the island, and
 * get an alert (with a sound, played by the backend) when it's up. Backend:
 * `src-tauri/src/providers/timer.rs`.
 */
import { TimerIcon } from "lucide-react";
import { useProvider } from "../../core/bridge";
import type { IslandModule, ModuleView } from "../../core/types";
import { countdownCompact } from "./components/Compact";
import { PANEL_SIZE } from "./components/PanelLayout";
import { Ring } from "./components/Ring";
import { TimerAlert } from "./components/TimerAlert";
import { TimerPanel } from "./components/TimerPanel";
import { TimerSettings } from "./components/TimerSettings";
import { type Countdown, IDLE } from "./countdown";
import { TIMER_ORANGE, TIMER_PROVIDER } from "./types";

/** Over music and a focus session: it's the shorter wait. A paused one lets anything else by. */
const PRIORITY: Record<Countdown["status"], number> = { idle: 0, running: 54, paused: 20, done: 85 };

export const timerModule: IslandModule = {
	id: "timer",
	title: "timer.title",
	settingsIcon: <TimerIcon size={15} />,
	SettingsSection: TimerSettings,
	useView(): ModuleView {
		const countdown = useProvider<Countdown>(TIMER_PROVIDER) ?? IDLE;
		const counting = countdown.status === "running" || countdown.status === "paused";
		const done = countdown.status === "done";

		return {
			active: counting || done,
			priority: PRIORITY[countdown.status],
			accent: TIMER_ORANGE,
			icon: counting ? (
				<Ring countdown={countdown} color={TIMER_ORANGE} size={17} stroke={2.5} />
			) : (
				<TimerIcon size={15} />
			),
			compact: countdownCompact(countdown, TIMER_ORANGE, <TimerIcon size={11} strokeWidth={2.6} />),
			expanded: <TimerPanel countdown={countdown} />,
			expandedSize: PANEL_SIZE,
			alert: done ? { content: <TimerAlert countdown={countdown} />, width: 450 } : undefined,
			activityKey: done ? "done" : undefined,
			attention: done,
			forceExpanded: done,
			requested: done,
		};
	},
};
