import { describe, expect, test } from "bun:test";
import { addDays, daysBetween, dueKind, fromDay, openByDay, sortTasks, type Task, toDay } from "./tasks";

const task = (id: string, extra: Partial<Task> = {}): Task => ({
	id,
	title: id,
	due: null,
	priority: "none",
	done: false,
	createdAt: 0,
	doneAt: null,
	...extra,
});
const order = (items: Task[]) => sortTasks(items).map((t) => t.id);

describe("local dates", () => {
	test("late evening and early morning stay on their local day", () => {
		expect(toDay(new Date(2026, 11, 20, 23, 59))).toBe("2026-12-20");
		expect(toDay(new Date(2026, 0, 5, 0, 1))).toBe("2026-01-05");
	});

	test("a day reads back as local midnight, and only real days do", () => {
		expect(fromDay("2026-12-20")?.getTime()).toBe(new Date(2026, 11, 20).getTime());
		expect(fromDay("2028-02-29")).not.toBeNull();
		for (const bad of ["2026-02-29", "2026-13-01", "2026-1-1", "", "tomorrow"]) expect(fromDay(bad)).toBeNull();
	});

	test("adding days crosses months, years and clock changes", () => {
		expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
		expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
		for (let n = -400; n <= 400; n++) expect(daysBetween("2026-06-15", addDays("2026-06-15", n))).toBe(n);
	});
});

describe("tasks", () => {
	test("what a due date means today", () => {
		expect(dueKind("2026-12-19", "2026-12-20")).toBe("overdue");
		expect(dueKind("2026-12-20", "2026-12-20")).toBe("today");
		expect(dueKind("2026-12-21", "2026-12-20")).toBe("tomorrow");
		expect(dueKind("2027-01-01", "2026-12-20")).toBe("later");
	});

	test("open first by date, then priority, then age; tasks without a date after dated ones", () => {
		expect(
			order([
				task("done", { done: true, due: "2020-01-01", priority: "high" }),
				task("undated high", { priority: "high" }),
				task("later", { due: "2026-12-30", priority: "high" }),
				task("today new", { due: "2026-12-20", createdAt: 2 }),
				task("today old", { due: "2026-12-20", createdAt: 1 }),
				task("today high", { due: "2026-12-20", priority: "high", createdAt: 3 }),
				task("overdue", { due: "2026-12-01" }),
				task("undated"),
			]),
		).toEqual(["overdue", "today high", "today old", "today new", "later", "undated high", "undated", "done"]);
	});

	test("the last one finished leads the finished ones, and the input is left alone", () => {
		const items = [task("a", { done: true, doneAt: 1 }), task("b", { done: true, doneAt: 2 })];
		expect(order(items)).toEqual(["b", "a"]);
		expect(items.map((t) => t.id)).toEqual(["a", "b"]);
	});

	test("only open tasks with a date count for the calendar", () => {
		const days = openByDay([
			task("a", { due: "2026-12-20" }),
			task("b", { due: "2026-12-20" }),
			task("c", { due: "2026-12-21", done: true }),
			task("d"),
		]);
		expect([...days]).toEqual([["2026-12-20", 2]]);
	});
});
