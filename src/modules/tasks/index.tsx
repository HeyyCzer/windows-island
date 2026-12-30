/**
 * Tasks: a small to-do list with optional dates and priorities. It never
 * opens the island by itself; days with something due get a dot in the clock's
 * calendar. Backend: `src-tauri/src/providers/tasks.rs`.
 */
import { ListTodoIcon } from "lucide-react";
import { useProvider } from "../../core/bridge";
import type { IslandModule, ModuleView } from "../../core/types";
import { TasksPanel } from "./components/TasksPanel";
import { TASKS_LIME, TASKS_PROVIDER, type TasksState } from "./tasks";

/** The quick add above the list, and paddings. */
const CHROME = 106;
const ROW = 34;
/** Longer lists scroll; shorter ones still leave room to edit a row. */
const MIN_ROWS = 3;
const MAX_ROWS = 6;

export const tasksModule: IslandModule = {
	id: "tasks",
	title: "tasks.title",
	settingsIcon: <ListTodoIcon size={15} />,
	useView(): ModuleView {
		const state = useProvider<TasksState>(TASKS_PROVIDER);
		const rows = Math.min(MAX_ROWS, Math.max(MIN_ROWS, state?.items.length ?? 0));
		return {
			active: false,
			priority: 0,
			accent: TASKS_LIME,
			icon: <ListTodoIcon size={15} color={TASKS_LIME} />,
			expanded: <TasksPanel state={state} />,
			expandedSize: { width: 560, height: CHROME + rows * ROW },
		};
	},
};
