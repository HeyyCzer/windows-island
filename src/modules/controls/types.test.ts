import { describe, expect, test } from "bun:test";
import { type Battery, batteryColor, type Display, displayNames } from "./types";

const display = (name: string | null, builtIn = false): Display => ({ id: String(name), name, builtIn, level: 50 });

describe("display names", () => {
	test("same-model monitors are numbered", () => {
		const names = displayNames([display("LG"), display("Dell"), display("LG")], "Built-in", "Monitor");
		expect(names).toEqual(["LG 1", "Dell", "LG 2"]);
	});
	test("a laptop's panel and a nameless monitor have a name", () => {
		expect(displayNames([display(null, true), display(null)], "Built-in", "Monitor")).toEqual(["Built-in", "Monitor"]);
	});
});

test("the battery warns at the levels the island alerts about", () => {
	const battery = (percent: number, onAc = false): Battery => ({ percent, onAc, charging: onAc, minutesLeft: null });
	const [normal, low, critical, plugged] = [battery(21), battery(20), battery(10), battery(5, true)].map(batteryColor);
	expect(new Set([normal, low, critical, plugged]).size).toBe(4);
	expect(batteryColor(battery(11))).toBe(low);
	expect(batteryColor(battery(90, true))).toBe(plugged);
});
