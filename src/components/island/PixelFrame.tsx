import { type CSSProperties, useMemo } from "react";
import { type Appearance, pixelRimBackground } from "../../core/appearance";
import { cn } from "../../core/cn";
import { PIXEL, type PixelDepth, pixelRing, pixelShadow } from "./pixel";

const layer = "pointer-events-none absolute";

/** Light on the glass's edge without a colored rim: bright from above, a faint bounce below. */
const BEVEL =
	"linear-gradient(180deg, rgb(255 255 255 / 0.34) 0 8px, rgb(255 255 255 / 0.13) 0 60%, rgb(255 255 255 / 0.2) 0)";
/** The next pixel in: where thick glass would bend what's behind it. */
const REFRACTION = "linear-gradient(180deg, rgb(255 255 255 / 0.09) 0 50%, rgb(0 0 0 / 0.16) 0)";

/** Behind the island: a hard, one-pixel-low shadow and, with a rim, a glow in two flat bands. */
export function PixelBackdrop({ depth, look }: { depth: PixelDepth; look: Appearance }) {
	const glow = look.glow && look.rim.length > 0 && look.rim[Math.floor(look.rim.length / 2)];
	const drop = glow ? 0 : PIXEL;
	const margin = 2 * PIXEL;
	const paths = useMemo(
		() => ({
			shadow: pixelShadow(depth, PIXEL),
			near: pixelRing(depth, -PIXEL, 0, margin),
			far: pixelRing(depth, -margin, -PIXEL, margin),
		}),
		[depth, margin],
	);
	if (!glow) {
		return <span className={cn(layer, "bg-black/45")} style={{ inset: -drop, clipPath: paths.shadow }} />;
	}
	return (
		<>
			<span className={cn(layer, "opacity-40")} style={{ inset: -margin, background: glow, clipPath: paths.near }} />
			<span className={cn(layer, "opacity-15")} style={{ inset: -margin, background: glow, clipPath: paths.far }} />
		</>
	);
}

/** On the glass, under the content: two stair-stepped glints and a dithered bottom edge. */
export function PixelGloss({ height }: { height: number }) {
	const rows = Math.ceil(height / PIXEL);
	const glints = useMemo(() => {
		const strip = (start: number, width: number) =>
			Array.from({ length: rows }, (_, y) => `M${start + rows - y} ${y}h${width}v1h-${width}z`).join("");
		return strip(0, 5) + strip(7, 2);
	}, [rows]);
	return (
		<>
			<svg
				aria-hidden="true"
				className={cn(layer, "top-0 right-[12%] fill-white/5")}
				width={(rows + 10) * PIXEL}
				height={rows * PIXEL}
				viewBox={`0 0 ${rows + 10} ${rows}`}
				shapeRendering="crispEdges"
			>
				<path d={glints} />
			</svg>
			<span
				className={cn(layer, "inset-x-0 bottom-0 h-2 opacity-6")}
				style={{
					background: `repeating-conic-gradient(#fff 0 25%, transparent 0 50%) 0 0 / ${2 * PIXEL}px ${2 * PIXEL}px`,
				}}
			/>
		</>
	);
}

/** The rim, one pixel ring inside another: the colored (or lit) edge and the glass's bend. */
export function PixelRim({ depth, look }: { depth: PixelDepth; look: Appearance }) {
	const colors = pixelRimBackground(look.rim);
	const width = colors ? look.thickness * 2 : PIXEL / 2;
	const paths = useMemo(
		() => ({ edge: pixelRing(depth, 0, width), inner: pixelRing(depth, width, width + PIXEL) }),
		[depth, width],
	);
	return (
		<>
			<span
				className={cn(layer, "inset-0 z-2 bg-(image:--rim-bg)", colors && look.animate && "animate-rim-spin")}
				style={{ "--rim-bg": colors ?? BEVEL, clipPath: paths.edge } as CSSProperties}
			/>
			<span className={cn(layer, "inset-0")} style={{ background: REFRACTION, clipPath: paths.inner }} />
		</>
	);
}
