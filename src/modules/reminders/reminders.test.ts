import { describe, expect, test } from "bun:test";
import { customTime, dayOffset, nextHour, quickTime, untilLabel, whenLabel } from "./reminders";

const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m).getTime();

describe("reminder times", () => {
	test("quick choices count from now; tomorrow is at nine", () => {
		expect(quickTime("in10", at(20, 14))).toBe(at(20, 14, 10));
		expect(quickTime("in60", at(20, 23, 30))).toBe(at(21, 0, 30));
		expect(quickTime("tomorrow", at(31, 23, 59))).toBe(new Date(2027, 0, 1, 9).getTime());
		// Just after midnight, tomorrow is still the next day.
		expect(quickTime("tomorrow", at(20, 0, 5))).toBe(at(21, 9));
	});

	test("a typed date and time are local, and must be complete and real", () => {
		expect(customTime("2026-12-20", "23:30")).toBe(at(20, 23, 30));
		expect(customTime("2026-12-20", "09:05:00")).toBe(at(20, 9, 5));
		for (const [day, time] of [
			["", "10:00"],
			["2026-12-20", ""],
			["2026-02-30", "10:00"],
			["2026-12-20", "24:00"],
		])
			expect(customTime(day, time)).toBeNull();
	});

	test("the fields start at the next full hour, over midnight too", () => {
		expect(nextHour(at(20, 14, 20))).toEqual({ day: "2026-12-20", time: "15:00" });
		expect(nextHour(at(20, 23, 20))).toEqual({ day: "2026-12-21", time: "00:00" });
	});

	test("the label names the day only when it isn't today", () => {
		const now = at(20, 14);
		expect(dayOffset(at(21, 0, 1), now)).toBe(1);
		expect(dayOffset(at(19, 23, 59), now)).toBe(-1);
		expect(whenLabel(at(20, 15), now, "pt-BR")).toBe("15:00");
		expect(whenLabel(at(21, 9), now, "pt-BR")).toBe("amanhã 09:00");
		expect(whenLabel(at(19, 9), now, "pt-BR")).toBe("ontem 09:00");
		expect(whenLabel(at(26, 9), now, "pt-BR")).toContain("26 de dez");
		expect(whenLabel(new Date(2027, 1, 1, 9).getTime(), now, "pt-BR")).toContain("2027");
	});

	test("the time left is in minutes, then half hours, then nothing", () => {
		const now = at(20, 14);
		expect(untilLabel(at(20, 14, 10), now, "en")).toBe("in 10 min.");
		expect(untilLabel(at(20, 15, 30), now, "en")).toBe("in 1.5 hr.");
		expect(untilLabel(at(20, 13, 55), now, "en")).toBe("5 min. ago");
		expect(untilLabel(now + 5_000, now, "en")).toBe("this minute");
		expect(untilLabel(at(22, 14), now, "en")).toBeNull();
	});
});
