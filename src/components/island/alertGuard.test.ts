import { describe, expect, test } from "bun:test";
import { createAlertGuard, DOUBLE_CLICK_MS } from "./alertGuard";

describe("alert guard", () => {
	test("a double click doesn't answer the next module's alert too", () => {
		const guard = createAlertGuard();
		expect(guard.ignores("reminders", 0)).toBe(false);
		guard.answered("reminders", 1000);
		expect(guard.ignores("focus", 1150)).toBe(true);
		expect(guard.ignores("focus", 1000 + DOUBLE_CLICK_MS)).toBe(false);
	});

	test("clicks on the same alert all count", () => {
		const guard = createAlertGuard();
		guard.answered("hydration", 1000);
		expect(guard.ignores("hydration", 1100)).toBe(false);
	});
});
