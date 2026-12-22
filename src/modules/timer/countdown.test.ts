import { describe, expect, test } from "bun:test";
import {
	type Countdown,
	clockLabel,
	durationLabel,
	IDLE,
	MINUTE,
	parseMinutes,
	progress,
	remaining,
	untilNextSecond,
} from "./countdown";

const running = (endsAt: number, totalMs: number): Countdown => ({
	status: "running",
	totalMs,
	endsAt,
	remainingMs: null,
});
const paused = (remainingMs: number, totalMs: number): Countdown => ({
	status: "paused",
	totalMs,
	endsAt: null,
	remainingMs,
});

describe("countdown", () => {
	test("time left follows the clock while running and stands still while paused", () => {
		expect(remaining(running(10_000, 5_000), 7_000)).toBe(3_000);
		expect(remaining(running(10_000, 5_000), 12_000)).toBe(0);
		expect(remaining(paused(3_000, 5_000), 99_000)).toBe(3_000);
		expect(remaining(IDLE, 1)).toBe(0);
		expect(remaining({ ...IDLE, status: "done", totalMs: 5_000 }, 1)).toBe(0);
	});

	test("the ring empties from full to nothing and never divides by zero", () => {
		expect(progress(running(10_000, 4_000), 6_000)).toBe(1);
		expect(progress(running(10_000, 4_000), 9_000)).toBe(0.25);
		// A clock set back must not overfill it.
		expect(progress(running(10_000, 4_000), 0)).toBe(1);
		expect(progress(IDLE, 0)).toBe(0);
	});

	test("the clock rounds up, so it starts at the full length", () => {
		expect(clockLabel(5 * MINUTE)).toBe("5:00");
		expect(clockLabel(5 * MINUTE - 10)).toBe("5:00");
		expect(clockLabel(1)).toBe("0:01");
		expect(clockLabel(0)).toBe("0:00");
		expect(clockLabel(61 * MINUTE + 5_000)).toBe("1:01:05");
	});

	test("each tick lands just after the label changes", () => {
		for (const left of [5 * MINUTE, 5 * MINUTE - 3, 1_001, 1_000, 999]) {
			const before = Math.ceil(left / 1000);
			expect(Math.ceil((left - untilNextSecond(left)) / 1000) + 1).toBe(before);
		}
	});

	test("lengths read in the user's language", () => {
		expect(durationLabel(25 * MINUTE, "en")).toBe("25 min");
		expect(durationLabel(90 * MINUTE, "en")).toBe("1 hr 30 min");
		expect(durationLabel(30_000, "en")).toBe("30 sec");
		expect(durationLabel(25 * MINUTE, "tr")).toBe("25 dk.");
	});

	test("typed minutes take decimals and refuse what the backend would", () => {
		expect(parseMinutes(" 25 ")).toBe(25 * MINUTE);
		expect(parseMinutes("1,5")).toBe(90_000);
		expect(parseMinutes("1440")).toBe(1440 * MINUTE);
		for (const bad of ["", ".", "0", "-5", "1441", "abc", "1e3", "5:00"]) expect(parseMinutes(bad)).toBeNull();
	});
});
