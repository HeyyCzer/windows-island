import { describe, expect, test } from "bun:test";
import { mayTakeOver } from "./typing";

describe("mayTakeOver", () => {
	test("any alert shows when the user isn't typing", () => {
		expect(mayTakeOver("timer", null)).toBe(true);
	});

	test("while typing, another module's alert waits", () => {
		expect(mayTakeOver("timer", "tasks")).toBe(false);
	});

	test("the panel being typed in stays, even if it's the one with an alert", () => {
		expect(mayTakeOver("reminders", "reminders")).toBe(true);
	});
});
