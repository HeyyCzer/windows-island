import { describe, expect, test } from "bun:test";
import { islandMode, mayInterrupt } from "./useIslandController";

const rest = {
	swallowed: false,
	hidden: false,
	expanded: false,
	alert: false,
	forceExpanded: false,
	peeking: false,
	tucked: false,
	busy: false,
};

describe("islandMode", () => {
	test("a reminder with an alert shows the alert, not the panel with tabs", () => {
		expect(islandMode({ ...rest, alert: true, forceExpanded: true })).toBe("alert");
	});

	test("a reminder without an alert still opens the full panel", () => {
		expect(islandMode({ ...rest, forceExpanded: true })).toBe("expanded");
	});

	test("opening the island on purpose shows the full panel over the alert", () => {
		expect(islandMode({ ...rest, expanded: true, alert: true, forceExpanded: true })).toBe("expanded");
	});

	test("an alert from a peek wins over the compact island", () => {
		expect(islandMode({ ...rest, alert: true, peeking: true, busy: true })).toBe("alert");
	});

	test("a fullscreen app still hides an alert", () => {
		expect(islandMode({ ...rest, hidden: true, alert: true })).toBe("hidden");
	});
});

describe("mayInterrupt", () => {
	test("anything may open the island when it isn't quiet", () => {
		expect(mayInterrupt({}, false, false)).toBe(true);
	});

	test("quiet, only what the user asked for does, whatever the permission setting", () => {
		expect(mayInterrupt({}, true, true)).toBe(false);
		expect(mayInterrupt({ requested: true }, true, false)).toBe(true);
	});

	test("quiet, a permission request follows its setting", () => {
		expect(mayInterrupt({ blocking: true }, true, true)).toBe(true);
		expect(mayInterrupt({ blocking: true }, true, false)).toBe(false);
	});
});
