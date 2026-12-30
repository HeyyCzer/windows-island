import type { IslandModule } from "../core/types";
import { activitiesModule } from "./activities";
import { aiAgentsModule } from "./ai-agents";
import { clipboardModule } from "./clipboard";
import { clockModule } from "./clock";
import { controlsModule } from "./controls";
import { findModule } from "./find";
import { focusModule } from "./focus";
import { githubModule } from "./github";
import { hydrationModule } from "./hydration";
import { monitorModule } from "./monitor";
import { musicModule } from "./music";
import { notificationsModule } from "./notifications";
import { remindersModule } from "./reminders";
import { shelfModule } from "./shelf";
import { tasksModule } from "./tasks";
import { timerModule } from "./timer";
import { weatherModule } from "./weather";

/**
 * Every module the island knows about, in tab order.
 *
 * Each module is a self-contained folder (`src/modules/<name>/`) with its own
 * components, hooks and CSS, exporting an `IslandModule` (see `core/types.ts`).
 * If it needs data from the OS, add a matching provider in
 * `src-tauri/src/providers/<name>/`.
 */
export const modules: IslandModule[] = [
	musicModule,
	aiAgentsModule,
	findModule,
	notificationsModule,
	activitiesModule,
	shelfModule,
	clipboardModule,
	githubModule,
	tasksModule,
	remindersModule,
	timerModule,
	focusModule,
	hydrationModule,
	controlsModule,
	monitorModule,
	weatherModule,
	clockModule,
];
