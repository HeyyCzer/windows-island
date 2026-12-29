import { describe, expect, test } from "bun:test";
import { cornerSteps, PIXEL, pixelDepth, pixelRing, pixelShadow, pixelShape, snap } from "./pixel";

describe("pixel corners", () => {
	test("the steps go from the left side up to the top, one axis at a time", () => {
		const steps = cornerSteps(4);
		expect(steps[0]).toEqual([0, 4]);
		expect(steps.at(-1)).toEqual([4, 0]);
		for (let i = 1; i < steps.length; i++) {
			const [dx, dy] = [steps[i][0] - steps[i - 1][0], steps[i][1] - steps[i - 1][1]];
			expect(dx === 0 || dy === 0).toBe(true);
			expect(dx).toBeGreaterThanOrEqual(0);
			expect(dy).toBeLessThanOrEqual(0);
		}
	});

	test("the corner is symmetric across its diagonal", () => {
		for (const depth of [1, 2, 4] as const) {
			const mirrored = cornerSteps(depth)
				.map(([x, y]) => [y, x])
				.reverse();
			expect(cornerSteps(depth) as number[][]).toEqual(mirrored);
		}
	});

	test("two corners always fit in the height", () => {
		for (const height of [5, 6, 8, 16, 34, 40, 230]) expect(pixelDepth(height) * 2 * PIXEL).toBeLessThanOrEqual(height);
		expect(pixelDepth(6)).toBe(0);
		expect(pixelDepth(36)).toBe(4);
	});

	test("sizes land on whole pixels", () => {
		expect(snap(265)).toBe(268);
		expect(snap(560)).toBe(560);
	});

	test("outlines have the points they should", () => {
		const corner = cornerSteps(4).length;
		expect(pixelShape(4).split(", calc(").length).toBeGreaterThan(1);
		// `min(a, b)` has its own comma: count the points by their y coordinate instead.
		expect(pixelShape(4).match(/min\(/g)).toHaveLength(corner * 4);
		expect(pixelRing(4, 0, 4).match(/min\(/g)).toHaveLength(corner * 8 + 2);
		expect(pixelShadow(4, 4).match(/min\(/g)).toHaveLength(corner * 4);
	});
});
