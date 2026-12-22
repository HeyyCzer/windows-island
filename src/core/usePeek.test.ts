import { describe, expect, test } from "bun:test";
import { peekWaits } from "./usePeek";

describe("peekWaits", () => {
	test("activity peeks right away when nothing is in its way", () => {
		expect(peekWaits({}, false, false)).toBe(false);
	});

	test("it waits while it's quiet, and behind an alert that isn't answered yet", () => {
		expect(peekWaits({}, true, false)).toBe(true);
		expect(peekWaits({}, false, true)).toBe(true);
	});

	test("what the user asked for never waits", () => {
		expect(peekWaits({ requested: true }, true, true)).toBe(false);
	});
});
