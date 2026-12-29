import { type CSSProperties, useMemo } from "react";
import { type Appearance, pixelRimBackground } from "../../core/appearance";
import { cn } from "../../core/cn";
import { PIXEL, type PixelDepth, pixelRing, pixelShadow } from "./pixel";

const layer = "pointer-events-none absolute";

/** Light on the glass's edge without a colored rim: bright from above, a faint bounce below. */
const BEVEL =
	"linear-gradient(180deg, rgb(255 255 255 / 0.5) 0 8px, rgb(255 255 255 / 0.22) 0 50%, rgb(255 255 255 / 0.12) 0 calc(100% - 8px), rgb(255 255 255 / 0.26) 0)";
/** The next pixel in: where thick glass would bend what's behind it. */
const REFRACTION =
	"linear-gradient(180deg, rgb(255 255 255 / 0.14) 0 8px, rgb(255 255 255 / 0.07) 0 33%, transparent 0 67%, rgb(0 0 0 / 0.12) 0 calc(100% - 8px), rgb(0 0 0 / 0.24) 0)";
/** The slab's volume, in flat bands: light gathers at the top, the bottom turns away from it. */
const VOLUME =
	"linear-gradient(180deg, rgb(255 255 255 / 0.1) 0 8px, rgb(255 255 255 / 0.05) 0 16px, transparent 0 calc(100% - 8px), rgb(0 0 0 / 0.24) 0)";

/** Behind the island: a dark outline over a hard shadow in two steps or, with a rim, a glow in two flat bands. */
export function PixelBackdrop({ depth, look }: { depth: PixelDepth; look: Appearance }) {
	const glow = look.glow && look.rim.length > 0 && look.rim[Math.floor(look.rim.length / 2)];
	const margin = 2 * PIXEL;
	const paths = useMemo(
		() => ({
			outline: pixelRing(depth, -PIXEL / 2, 0, margin),
			shadow: pixelShadow(depth, PIXEL),
			fall: pixelShadow(depth, margin),
			near: pixelRing(depth, -PIXEL, 0, margin),
			far: pixelRing(depth, -margin, -PIXEL, margin),
		}),
		[depth, margin],
	);
	if (!glow) {
		return (
			<>
				<span className={cn(layer, "bg-black/20")} style={{ inset: -margin, clipPath: paths.fall }} />
				<span className={cn(layer, "bg-black/45")} style={{ inset: -PIXEL, clipPath: paths.shadow }} />
				<span className={cn(layer, "bg-black/50")} style={{ inset: -margin, clipPath: paths.outline }} />
			</>
		);
	}
	return (
		<>
			<span className={cn(layer, "opacity-40")} style={{ inset: -margin, background: glow, clipPath: paths.near }} />
			<span className={cn(layer, "opacity-15")} style={{ inset: -margin, background: glow, clipPath: paths.far }} />
		</>
	);
}

/** On the glass, under the content: the slab's shading, two stair-stepped glints and a dithered start of the shade. */
export function PixelGloss({ height }: { height: number }) {
	const rows = Math.ceil(height / PIXEL);
	const glints = useMemo(() => {
		const strip = (start: number, width: number) =>
			Array.from({ length: rows }, (_, y) => `M${start + rows - y} ${y}h${width}v1h-${width}z`).join("");
		return strip(0, 5) + strip(7, 2);
	}, [rows]);
	return (
		<>
			<span className={cn(layer, "inset-0")} style={{ background: VOLUME }} />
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
				className={cn(layer, "inset-x-0 bottom-2 h-1 opacity-20")}
				style={{
					background: `repeating-conic-gradient(#000 0 25%, transparent 0 50%) 0 0 / ${2 * PIXEL}px ${2 * PIXEL}px`,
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
