import { useEffect, useState } from "react";
import { usePixelStyle } from "./appearance";
import { drawPixelArt } from "./pixelArt";

/** One pixel of a picture's pixel art, in CSS px: finer than the island's own, so covers stay recognizable. */
const CELL = 2;
/** Up to this size (px) a picture is too small to spare detail: its pixels are the screen's. */
const TINY = 48;
/** Colors in a picture's palette. */
const COLORS = 48;

/** Pixels along each side of a picture drawn `size` px wide, each a whole number of screen pixels. */
function gridOf(size: number) {
	const scale = window.devicePixelRatio || 1;
	const cell = Math.max(1, Math.round((size <= TINY ? 1 : CELL) * scale));
	return Math.max(1, Math.round((size * scale) / cell));
}

/** Center-crops a picture to a square `grid` wide; undefined when it can't be read (another site's image). */
async function pixelate(src: string, grid: number): Promise<string | undefined> {
	const img = new Image();
	img.crossOrigin = "anonymous";
	img.src = src;
	try {
		await img.decode();
		const canvas = document.createElement("canvas");
		canvas.width = grid;
		canvas.height = grid;
		const ctx = canvas.getContext("2d");
		if (!ctx) return undefined;
		const side = Math.min(img.naturalWidth, img.naturalHeight);
		ctx.imageSmoothingQuality = "high";
		const [x, y] = [(img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2];
		ctx.drawImage(img, x, y, side, side, 0, 0, grid, grid);
		const image = ctx.getImageData(0, 0, grid, grid);
		drawPixelArt(image.data, grid, COLORS);
		ctx.putImageData(image, 0, 0);
		return canvas.toDataURL();
	} catch {
		return undefined;
	}
}

/** `src` as pixel art, to draw `size` px wide, in the Pixel style (the picture itself in the others, and until it's ready). */
export function usePixelArt(src: string | null | undefined, size: number) {
	const pixel = usePixelStyle();
	const [art, setArt] = useState<{ src: string; size: number; url: string }>();
	useEffect(() => {
		if (!pixel || !src) return;
		let live = true;
		pixelate(src, gridOf(size)).then((url) => live && url && setArt({ src, size, url }));
		return () => {
			live = false;
		};
	}, [pixel, src, size]);
	const ready = pixel && art?.src === src && art?.size === size;
	return { src: ready ? art?.url : src, pixelated: ready };
}
