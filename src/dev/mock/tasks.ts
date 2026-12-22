import { addDays, fromDay, type Task, type TasksState, toDay } from "../../modules/tasks/tasks";
import { defineMock, provider } from "./kit";

/** Same limit as the backend, in characters. */
const MAX_TITLE = 200;
let nextId = 1;

const task = (title: string, extra: Partial<Task> = {}): Task => ({
	id: `task-${nextId++}`,
	title,
	due: null,
	priority: "none",
	done: false,
	createdAt: Date.now() + nextId,
	doneAt: null,
	...extra,
});

const state = provider<TasksState>("tasks", { items: [] });
const edit = (fn: (items: Task[]) => Task[]) => state.set((s) => ({ items: fn(s.items) }));

const sample = () => {
	const today = toDay(new Date());
	return [
		task("Pay the electricity bill", { due: addDays(today, -2), priority: "high" }),
		task("Review the pull request", { due: today, priority: "medium" }),
		task("Buy coffee", { due: today }),
		task("Book the hotel for the trip", { due: addDays(today, 1), priority: "low" }),
		task("Renew the passport", { due: addDays(today, 12) }),
		task("Read the book that has been on the shelf since last year and is still waiting"),
		task("Water the plants", { done: true, doneAt: Date.now() }),
	];
};

/** The fields of an `add` / `update`, checked as the backend does. */
const check = ({ title, due, priority }: Partial<Task>): Partial<Task> => {
	const trimmed = title?.trim();
	if (trimmed !== undefined && (!trimmed || [...trimmed].length > MAX_TITLE)) throw new Error("invalid title");
	if (due && !fromDay(due)) throw new Error("invalid date");
	return {
		...(trimmed === undefined ? {} : { title: trimmed }),
		// `null` clears the date, a missing one keeps it.
		...(due === undefined ? {} : { due }),
		...(priority === undefined ? {} : { priority }),
	};
};

export const tasks = defineMock({
	label: "Tasks",
	start: () => state.set({ items: sample() }),
	controls: [
		{ kind: "button", label: "Sample list", run: () => state.set({ items: sample() }) },
		{ kind: "button", label: "Clear", run: () => state.set({ items: [] }) },
	],
	actions: {
		tasks: {
			add: (payload) => {
				const { title = "", ...rest } = check({ title: "", ...(payload as Partial<Task>) });
				edit((items) => [...items, task(title, rest)]);
			},
			update: (payload) => {
				const { id, ...rest } = payload as Partial<Task>;
				const patch = check(rest);
				edit((items) => items.map((t) => (t.id === id ? { ...t, ...patch } : t)));
			},
			toggle: (payload) => {
				const { id } = payload as { id: string };
				edit((items) =>
					items.map((t) => (t.id === id ? { ...t, done: !t.done, doneAt: t.done ? null : Date.now() } : t)),
				);
			},
			remove: (payload) => {
				const { id } = payload as { id: string };
				edit((items) => items.filter((t) => t.id !== id));
			},
			clearDone: () => edit((items) => items.filter((t) => !t.done)),
		},
	},
});
