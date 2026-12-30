/** Shapes and rules of the tasks list. Mirrors `src-tauri/src/providers/tasks.rs`. */

export const TASKS_PROVIDER = "tasks";
export const TASKS_LIME = "#A6D854";
/** Longest title the backend takes. */
export const MAX_TITLE = 200;

/** In the order the priority button goes through them. */
export const PRIORITIES = ["none", "low", "medium", "high"] as const;
export type Priority = (typeof PRIORITIES)[number];

export interface Task {
	id: string;
	title: string;
	/** Local date, `YYYY-MM-DD`. */
	due: string | null;
	priority: Priority;
	done: boolean;
	/** Unix ms. */
	createdAt: number;
	doneAt: number | null;
}

export interface TasksState {
	items: Task[];
}

/** A local date as `YYYY-MM-DD` (never `toISOString`, which is UTC). */
export function toDay(date: Date): string {
	const pad = (n: number, length = 2) => String(n).padStart(length, "0");
	return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Local midnight of a `YYYY-MM-DD` date (`new Date(day)` would read it as UTC); null if there is no such day. */
export function fromDay(day: string): Date | null {
	const [, y, m, d] = day.match(/^(\d{4})-(\d{2})-(\d{2})$/) ?? [];
	if (!y) return null;
	const date = new Date(Number(y), Number(m) - 1, Number(d));
	return toDay(date) === day ? date : null;
}

/** Whole days from `from` to `to`, whatever daylight saving does in between. */
export function daysBetween(from: string, to: string): number {
	const utc = (day: string) => {
		const [y, m, d] = day.split("-").map(Number);
		return Date.UTC(y, m - 1, d);
	};
	return Math.round((utc(to) - utc(from)) / 86_400_000);
}

export function addDays(day: string, n: number): string {
	const [y, m, d] = day.split("-").map(Number);
	return toDay(new Date(y, m - 1, d + n));
}

export type DueKind = "overdue" | "today" | "tomorrow" | "later";

export function dueKind(due: string, today: string): DueKind {
	const days = daysBetween(today, due);
	if (days < 0) return "overdue";
	if (days === 0) return "today";
	return days === 1 ? "tomorrow" : "later";
}

/** Open ones first: earliest date (none last), then priority, then oldest. Finished ones follow, latest first. */
export function sortTasks(items: Task[]): Task[] {
	return [...items].sort((a, b) => {
		if (a.done !== b.done) return a.done ? 1 : -1;
		if (a.done) return (b.doneAt ?? 0) - (a.doneAt ?? 0) || a.createdAt - b.createdAt;
		if (a.due !== b.due) {
			if (!a.due || !b.due) return a.due ? -1 : 1;
			return a.due < b.due ? -1 : 1;
		}
		return PRIORITIES.indexOf(b.priority) - PRIORITIES.indexOf(a.priority) || a.createdAt - b.createdAt;
	});
}

/** Local date → open tasks due that day, for the month calendar. */
export function openByDay(items: Task[]): Map<string, number> {
	const days = new Map<string, number>();
	for (const { due, done } of items) if (due && !done) days.set(due, (days.get(due) ?? 0) + 1);
	return days;
}
