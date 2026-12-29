import type { ModuleEntry } from "./types";

/**
 * The tab the open island shows until the user picks one: the busiest module
 * (`busiestId`) when it opens. From then on the one on screen (`shownId`)
 * stays, so an alert can't swap the panel under the pointer (dragging the
 * volume raises one), unless it's gone or has nothing left to show.
 */
export function defaultTab(entries: ModuleEntry[], busiestId: string | undefined, shownId: string | null) {
	const shown = entries.find((e) => e.module.id === shownId);
	if (shown && !shown.view.hidden) return shownId;
	return busiestId ?? entries.find((e) => !e.view.hidden)?.module.id ?? null;
}
