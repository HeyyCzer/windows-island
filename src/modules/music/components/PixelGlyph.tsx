/** Player icons on a grid of 8 pixels, one string per row (`#` is a filled pixel). */
const GLYPHS = {
	play: [".##.....", ".####...", ".######.", ".#######", ".#######", ".######.", ".####...", ".##....."],
	pause: [".##..##.", ".##..##.", ".##..##.", ".##..##.", ".##..##.", ".##..##.", ".##..##.", ".##..##."],
	next: ["........", ".#....#.", ".##...#.", ".####.#.", ".####.#.", ".##...#.", ".#....#.", "........"],
	previous: ["........", ".#....#.", ".#...##.", ".#.####.", ".#.####.", ".#...##.", ".#....#.", "........"],
};

export type PixelGlyphName = keyof typeof GLYPHS;

/** A player icon as pixel art, lit from above: the last rows are a shade darker. Sizes in multiples of 8 stay crisp. */
export function PixelGlyph({ name, size }: { name: PixelGlyphName; size: number }) {
	const rows = GLYPHS[name];
	const path = (from: number, to: number) =>
		rows
			.slice(from, to)
			.flatMap((row, y) => [...row].map((pixel, x) => (pixel === "#" ? `M${x} ${y + from}h1v1h-1z` : "")))
			.join("");
	return (
		<svg aria-hidden="true" width={size} height={size} viewBox="0 0 8 8" fill="currentColor">
			<path d={path(0, 6)} />
			<path d={path(6, 8)} opacity={0.72} />
		</svg>
	);
}
