import { describe, expect, test } from "bun:test";
import { lineAt, parseLrc, partAt, splitLine } from "./lyrics";

const LRC = `[ar:Someone]
[ti:A song]
[00:12.50]First line
[00:15.00][01:15.00]Chorus
[00:18.2]  Third line
[00:21.00]
[00:25.000]After the break`;

describe("parseLrc", () => {
	test("reads timed lines in order and skips tags", () => {
		const lines = parseLrc(LRC);
		expect(lines.map((l) => l.ms)).toEqual([12500, 15000, 18200, 21000, 25000, 75000]);
		expect(lines[0].text).toBe("First line");
		expect(lines[2].text).toBe("Third line");
	});

	test("a repeated chorus appears at each of its times", () => {
		expect(
			parseLrc(LRC)
				.filter((l) => l.text === "Chorus")
				.map((l) => l.ms),
		).toEqual([15000, 75000]);
	});

	test("an empty timed line marks a break", () => {
		expect(parseLrc(LRC)[3]).toEqual({ ms: 21000, text: "" });
	});

	test("Windows line endings work too", () => {
		expect(parseLrc("[00:01.00]a\r\n[00:02.00]b").map((l) => l.text)).toEqual(["a", "b"]);
	});
});

describe("lineAt", () => {
	const lines = parseLrc(LRC);
	test("nothing before the first line", () => {
		expect(lineAt(lines, 1000)).toBe(-1);
	});
	test("the line that started last", () => {
		expect(lineAt(lines, 12500)).toBe(0);
		expect(lineAt(lines, 17999)).toBe(1);
		expect(lineAt(lines, 22000)).toBe(3);
		expect(lineAt(lines, 999999)).toBe(lines.length - 1);
	});
});

describe("splitLine", () => {
	// Every character is 1 wide.
	const split = (text: string, room: number) => splitLine(text, room, (s) => s.length);

	test("a line that fits stays whole", () => {
		expect(split("Short line", 10)).toEqual(["Short line"]);
	});
	test("a longer one is cut between words, in parts that fit", () => {
		const text = "The quick brown fox jumps over the lazy dog and runs away";
		const parts = split(text, 22);
		expect(parts).toHaveLength(3);
		expect(parts.every((p) => p.length <= 22)).toBe(true);
		expect(parts.join(" ")).toBe(text);
	});
	test("no word is left alone at the end", () => {
		expect(split("one two three four five", 20)).toEqual(["one two three", "four five"]);
	});
	test("text without spaces is cut too", () => {
		const text = "今日はとても天気がいいですね、散歩に行きましょう";
		const parts = split(text, 14);
		expect(parts).toHaveLength(2);
		expect(parts.every((p) => p.length <= 14)).toBe(true);
		expect(parts.join("")).toBe(text);
	});
	test("a single word that is too long stays whole", () => {
		expect(split("Supercalifragilistic", 10)).toEqual(["Supercalifragilistic"]);
	});
	test("nothing is cut before the width is known", () => {
		expect(split("Some line", 0)).toEqual(["Some line"]);
	});
});

describe("partAt", () => {
	const parts = ["aaaaaaaaaa", "bbbbbbbbbb"];
	test("shares the line's time by length", () => {
		expect(partAt(parts, 0, 2000)).toBe(0);
		expect(partAt(parts, 999, 2000)).toBe(0);
		expect(partAt(parts, 1000, 2000)).toBe(1);
		expect(partAt(["aaaaa", "bbbbbbbbbbbbbbb"], 500, 2000)).toBe(1);
	});
	test("a long pause after the line doesn't hold back the next part", () => {
		expect(partAt(parts, 1500, 20_000)).toBe(1);
		expect(partAt(parts, 1500, Number.POSITIVE_INFINITY)).toBe(1);
	});
	test("stays on the last part until the line is over", () => {
		expect(partAt(parts, 60_000, 2000)).toBe(1);
	});
	test("a whole line is its only part", () => {
		expect(partAt(["a line"], 0, 0)).toBe(0);
	});
});
