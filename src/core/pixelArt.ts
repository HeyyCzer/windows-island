/**
 * Turns a small picture's pixels into pixel art: a palette of its own, a few
 * colors wide, with ordered dithering where a gradient falls between two.
 */

type Rgb = [r: number, g: number, b: number];

/** 4×4 Bayer matrix, as offsets around zero (−0.5…0.5). */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);
/** How far dithering may push a channel (0–255). */
const DITHER = 8;
/** How much of the difference to its neighbors each pixel gains, so shapes keep their edges this small. */
const SHARPEN = 0.35;
/** Color boost: averaging many pixels into one washes a picture out. */
const SATURATION = 1.15;

/** The picture's own palette by median cut: up to `size` colors, each the average of a similar group. */
export function paletteOf(pixels: Uint8ClampedArray, size: number): Rgb[] {
	const all: Rgb[] = [];
	for (let i = 0; i < pixels.length; i += 4) all.push([pixels[i], pixels[i + 1], pixels[i + 2]]);
	const boxes = [boxOf(all)];
	while (boxes.length < size) {
		// Splitting the widest range (weighed by how much of the picture it covers) helps the most.
		const box = boxes.reduce((a, b) => (b.weight > a.weight ? b : a));
		if (!box.weight) break;
		box.colors.sort((a, b) => a[box.channel] - b[box.channel]);
		const half = box.colors.length >> 1;
		boxes.splice(boxes.indexOf(box), 1, boxOf(box.colors.slice(0, half)), boxOf(box.colors.slice(half)));
	}
	return boxes.map(({ colors }) => {
		const mean = (c: number) => Math.round(colors.reduce((sum, color) => sum + color[c], 0) / colors.length);
		return [mean(0), mean(1), mean(2)];
	});
}

function boxOf(colors: Rgb[]) {
	const min = [255, 255, 255];
	const max = [0, 0, 0];
	for (const color of colors) {
		for (let c = 0; c < 3; c++) {
			min[c] = Math.min(min[c], color[c]);
			max[c] = Math.max(max[c], color[c]);
		}
	}
	const ranges = max.map((v, c) => v - min[c]);
	const range = Math.max(...ranges);
	return { colors, channel: ranges.indexOf(range), weight: range * Math.sqrt(colors.length) };
}

/** Sharpens the edges and brings the colors back up, in place. */
function enhance(pixels: Uint8ClampedArray, width: number) {
	const source = pixels.slice();
	const height = source.length / 4 / width;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const i = (y * width + x) * 4;
			const around = [
				(y * width + Math.max(0, x - 1)) * 4,
				(y * width + Math.min(width - 1, x + 1)) * 4,
				(Math.max(0, y - 1) * width + x) * 4,
				(Math.min(height - 1, y + 1) * width + x) * 4,
			];
			const sharp = [0, 1, 2].map((c) => {
				const blur = around.reduce((sum, n) => sum + source[n + c], 0) / 4;
				return source[i + c] + (source[i + c] - blur) * SHARPEN;
			});
			const gray = sharp[0] * 0.3 + sharp[1] * 0.59 + sharp[2] * 0.11;
			for (let c = 0; c < 3; c++) pixels[i + c] = gray + (sharp[c] - gray) * SATURATION;
		}
	}
}

/** Redraws RGBA `pixels` (rows of `width`) as pixel art in `colors` colors, in place. */
export function drawPixelArt(pixels: Uint8ClampedArray, width: number, colors: number) {
	enhance(pixels, width);
	const palette = paletteOf(pixels, colors);
	for (let i = 0; i < pixels.length; i += 4) {
		const at = i / 4;
		const shift = BAYER[(Math.floor(at / width) % 4) * 4 + ((at % width) % 4)] * DITHER;
		const [r, g, b] = nearest(palette, pixels[i] + shift, pixels[i + 1] + shift, pixels[i + 2] + shift);
		pixels[i] = r;
		pixels[i + 1] = g;
		pixels[i + 2] = b;
	}
}

/** The closest palette color, with the channels weighed the way the eye does. */
function nearest(palette: Rgb[], r: number, g: number, b: number) {
	let best = palette[0];
	let least = Number.POSITIVE_INFINITY;
	for (const color of palette) {
		const distance = 3 * (color[0] - r) ** 2 + 6 * (color[1] - g) ** 2 + (color[2] - b) ** 2;
		if (distance < least) {
			least = distance;
			best = color;
		}
	}
	return best;
}
