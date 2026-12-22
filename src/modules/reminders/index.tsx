/**
 * Reminders: a line of text and a time. When it comes, the reminder takes over
 * the island until it's snoozed or done. The backend keeps the list, watches
 * the clock and plays the sound: `src-tauri/src/providers/reminders.rs`.
 */
import { BellRingIcon } from "lucide-react";
import { Marquee } from "../../components/Marquee";
import { useProvider } from "../../core/bridge";
import { useSetting } from "../../core/settings";
import type { IslandModule, ModuleView } from "../../core/types";
import { RemindersAlert } from "./components/RemindersAlert";
import { RemindersPanel } from "./components/RemindersPanel";
import { RemindersSettings } from "./components/RemindersSettings";
import { REMINDERS_PINK, REMINDERS_PROVIDER, type RemindersState } from "./reminders";
import { reminderSnooze } from "./settings";

/** The form above the list, its line for a custom time, and paddings. */
const CHROME = 136;
const ROW = 34;
/** Longer lists scroll; shorter ones still leave room to edit a row. */
const MIN_ROWS = 3;
const MAX_ROWS = 6;

export const remindersModule: IslandModule = {
	id: "reminders",
	title: "reminders.title",
	settingsIcon: <BellRingIcon size={14} />,
	SettingsSection: RemindersSettings,
	useView(): ModuleView {
		const state = useProvider<RemindersState>(REMINDERS_PROVIDER);
		const snooze = useSetting(reminderSnooze);
		const items = state?.items ?? [];
		// Answered one after another, the oldest first.
		const waiting = items.filter((r) => r.due);
		const next = waiting.at(0);
		const more = waiting.length - 1;
		const rows = Math.min(MAX_ROWS, Math.max(MIN_ROWS, items.length));

		return {
			active: !!next,
			// The user asked for this moment: over a meeting about to start and the hydration reminder.
			priority: 70,
			accent: REMINDERS_PINK,
			icon: <BellRingIcon size={14} color={REMINDERS_PINK} />,
			compact: next && {
				left: (
					<>
						<BellRingIcon size={14} color={REMINDERS_PINK} className="flex-none" />
						<Marquee text={next.text} className="max-w-55 min-w-0 text-[13px] font-semibold" />
					</>
				),
				right: more > 0 && <span className="text-[12px] font-[650] text-[#ffa9cd]">+{more}</span>,
				width: 320,
			},
			alert: next && {
				content: <RemindersAlert reminder={next} more={more} snooze={snooze} />,
				width: 460,
				height: 60,
			},
			expanded: <RemindersPanel state={state} snooze={snooze} />,
			expandedSize: { width: 560, height: CHROME + rows * ROW },
			activityKey: next && `${next.id}:${next.at}`,
			attention: !!next,
			forceExpanded: !!next,
			requested: !!next,
		};
	},
};
