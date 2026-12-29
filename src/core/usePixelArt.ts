import { useEffect, useState } from "react";
import { useAppearance } from "./appearance";

/** Pixels along each side of a picture turned into pixel art. */
const GRID = 28;

/** Center-crops a picture to a square `GRID` wide; undefined when it can't be read (another site's image). */
async function pixelate(src: string): Promise<string | undefined> {
	const img = new Image();
	img.crossOrigin = "anonymous";
	img.src = src;
	try {
		await img.decode();
		const canvas = document.createElement("canvas");
		canvas.width = GRID;
		canvas.height = GRID;
		const ctx = canvas.getContext("2d");
		if (!ctx) return undefined;
		const side = Math.min(img.naturalWidth, img.naturalHeight);
		ctx.imageSmoothingQuality = "high";
		const [x, y] = [(img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2];
		ctx.drawImage(img, x, y, side, side, 0, 0, GRID, GRID);
		return canvas.toDataURL();
	} catch {
		return undefined;
	}
}

/** `src` as pixel art in the Pixel style (the picture itself in the others, and until it's ready). */
export function usePixelArt(src: string | null | undefined) {
	const pixel = useAppearance().style === "pixel";
	const [art, setArt] = useState<{ src: string; url: string }>();
	useEffect(() => {
		if (!pixel || !src) return;
		let live = true;
		pixelate(src).then((url) => live && url && setArt({ src, url }));
		return () => {
			live = false;
		};
	}, [pixel, src]);
	const ready = pixel && art?.src === src;
	return { src: ready ? art?.url : src, pixelated: ready };
}
