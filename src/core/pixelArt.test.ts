import { describe, expect, test } from "bun:test";
import { drawPixelArt, paletteOf } from "./pixelArt";

const image = (colors: number[][]) => new Uint8ClampedArray(colors.flatMap((c) => [...c, 255]));
const colorsIn = (pixels: Uint8ClampedArray) => {
	const seen = new Set<string>();
	for (let i = 0; i < pixels.length; i += 4) seen.add(pixels.slice(i, i + 3).join());
	return seen;
};

describe("pixel art", () => {
	test("a picture with few colors keeps exactly those", () => {
		const palette = paletteOf(
			image([
				[255, 0, 0],
				[0, 0, 255],
				[255, 0, 0],
				[0, 0, 255],
			]),
			8,
		);
		expect(palette.map(String).sort()).toEqual(["0,0,255", "255,0,0"]);
	});

	test("a gradient comes down to the palette's size and stays opaque", () => {
		const pixels = image(Array.from({ length: 256 }, (_, i) => [i, i, 255 - i]));
		drawPixelArt(pixels, 16, 12);
		expect(colorsIn(pixels).size).toBeGreaterThan(6);
		expect(colorsIn(pixels).size).toBeLessThanOrEqual(12);
		expect(pixels.filter((_, i) => i % 4 === 3).every((a) => a === 255)).toBe(true);
	});

	test("a flat picture stays flat", () => {
		const pixels = image(Array.from({ length: 16 }, () => [90, 90, 90]));
		drawPixelArt(pixels, 4, 32);
		expect([...colorsIn(pixels)]).toEqual(["90,90,90"]);
	});
});
