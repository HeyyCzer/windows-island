import { describe, expect, test } from "bun:test";
import { defaultTab } from "./defaultTab";
import type { ModuleEntry } from "./types";

const entry = (id: string, hidden = false) => ({ module: { id }, view: { hidden } }) as ModuleEntry;

describe("default tab", () => {
	test("opening goes to the busiest module, or the first one with something to show", () => {
		expect(defaultTab([entry("clock"), entry("music")], "music", null)).toBe("music");
		expect(defaultTab([entry("shelf", true), entry("clock")], undefined, null)).toBe("clock");
		expect(defaultTab([], undefined, null)).toBeNull();
	});

	test("an alert that becomes the busiest doesn't take the place of the tab on screen", () => {
		// Dragging the computer's volume in the music panel raises the volume alert.
		expect(defaultTab([entry("activities"), entry("music")], "activities", "music")).toBe("music");
	});

	test("it moves on once the tab on screen is gone or has nothing to show", () => {
		expect(defaultTab([entry("activities", true), entry("music")], "music", "activities")).toBe("music");
		expect(defaultTab([entry("music")], "music", "activities")).toBe("music");
	});
});
