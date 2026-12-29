/**
 * Shapes of the Pixel style: corners cut in steps of one "pixel", as CSS
 * polygons. The native glass draws the same steps (`pixel_insets` in
 * `glass.rs`), so the blur ends exactly where the island does.
 */

/** One pixel of the island's pixel art, in CSS px. */
export const PIXEL = 4;

/** How far each row is inset from the side, top row first, in pixels, by corner depth. */
const INSETS: Record<PixelDepth, number[]> = {
	0: [],
	1: [1],
	2: [2, 1],
	4: [4, 2, 1, 1],
};

/** Rows a stepped corner takes. */
export type PixelDepth = 0 | 1 | 2 | 4;

/** The deepest corner that fits a shape this tall (a tucked sliver stays square). */
export function pixelDepth(height: number): PixelDepth {
	if (height >= 8 * PIXEL) return 4;
	if (height >= 4 * PIXEL) return 2;
	return height >= 2 * PIXEL ? 1 : 0;
}

/** Rounds a size up to whole pixels, so opposite corners sit on the same grid. */
export const snap = (size: number) => Math.ceil(size / PIXEL) * PIXEL;

type Point = [x: number, y: number];

/** The top-left corner's outline in pixels, from the left side up to the top. */
export function cornerSteps(depth: PixelDepth): Point[] {
	const insets = INSETS[depth];
	const points: Point[] = [];
	let x = 0;
	for (let row = insets.length - 1; row >= 0; row--) {
		if (insets[row] === x) continue;
		points.push([x, row + 1], [insets[row], row + 1]);
		x = insets[row];
	}
	points.push([x, 0]);
	return points;
}

/**
 * The four corners clockwise from the top left. `inset` moves the outline
 * inward (px, negative grows it); `margin` is how much bigger than the island
 * the clipped element is on every side.
 */
function corners(depth: PixelDepth, inset: number, margin: number) {
	const steps = cornerSteps(depth);
	const near = ([x]: Point) => `${x * PIXEL + inset + margin}px`;
	const far = ([x]: Point) => `calc(100% - ${x * PIXEL + inset + margin}px)`;
	// While a spring is still shorter than its corners, the rows shrink instead of crossing over.
	const row = (y: number) => (depth ? `min(${y * PIXEL}px, ${(y * 50) / depth}%)` : "0px");
	const top = ([, y]: Point) => `calc(${row(y)} + ${inset + margin}px)`;
	const bottom = ([, y]: Point) => `calc(100% - ${row(y)} - ${inset + margin}px)`;
	const back = [...steps].reverse();
	return {
		topLeft: steps.map((p) => `${near(p)} ${top(p)}`),
		topRight: back.map((p) => `${far(p)} ${top(p)}`),
		bottomRight: steps.map((p) => `${far(p)} ${bottom(p)}`),
		bottomLeft: back.map((p) => `${near(p)} ${bottom(p)}`),
	};
}

function outline(depth: PixelDepth, inset: number, margin: number) {
	const c = corners(depth, inset, margin);
	return [...c.topLeft, ...c.topRight, ...c.bottomRight, ...c.bottomLeft];
}

/** `clip-path` for the island's body. */
export function pixelShape(depth: PixelDepth) {
	return `polygon(${outline(depth, 0, 0).join(", ")})`;
}

/**
 * `clip-path` for a band that follows the outline, from `from` to `to` px
 * inward (negative: outside the island, on an element grown by `margin`).
 */
export function pixelRing(depth: PixelDepth, from: number, to: number, margin = 0) {
	const outer = outline(depth, from, margin);
	const inner = outline(depth, to, margin);
	return `polygon(evenodd, ${[...outer, outer[0], ...inner, inner[0]].join(", ")})`;
}

/** `clip-path` for the hard shadow: the bottom edge again, `drop` px lower (on an element grown by `drop`). */
export function pixelShadow(depth: PixelDepth, drop: number) {
	const edge = corners(depth, 0, drop);
	const lower = [...edge.bottomRight, ...edge.bottomLeft];
	const shifted = lower.map((p) => {
		const [x, y] = split(p);
		return `${x} calc(${y} + ${drop}px)`;
	});
	return `polygon(${[...shifted, ...lower.reverse()].join(", ")})`;
}

/** Splits `"calc(a) calc(b)"` or `"4px calc(b)"` into its two coordinates. */
function split(point: string): [string, string] {
	const at = point.startsWith("calc") ? point.indexOf(") ") + 1 : point.indexOf(" ");
	return [point.slice(0, at), point.slice(at + 1)];
}
