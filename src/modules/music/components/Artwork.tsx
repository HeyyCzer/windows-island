import { MusicIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { usePixelStyle } from "../../../core/appearance";
import { usePixelArt } from "../../../core/usePixelArt";

/** The Pixel style's frame: a dark outline and a hard shadow around the cover, a lit and a shaded edge on it. */
function pixelFrame(size: number, glow?: string) {
	const px = size > 48 ? 2 : 1;
	return {
		outside: [
			`0 0 0 ${px}px rgb(0 0 0 / 0.6)`,
			`0 ${px * 3}px 0 ${px}px rgb(0 0 0 / 0.35)`,
			...(glow ? [`0 0 0 ${px * 3}px ${glow}40`] : []),
		].join(", "),
		inside: `inset ${px}px ${px}px 0 rgb(255 255 255 / 0.35), inset -${px}px -${px}px 0 rgb(0 0 0 / 0.4)`,
	};
}

/** Album art that cross-fades (zoom + blur) whenever the track changes. */
export function Artwork({
	src,
	size,
	radius,
	trackKey,
	glow,
}: {
	src: string | null | undefined;
	size: number;
	radius: number;
	trackKey?: string;
	glow?: string;
}) {
	const art = usePixelArt(src, size);
	const look = usePixelStyle() ? pixelFrame(size, glow) : undefined;
	return (
		<div
			className="relative flex-none overflow-hidden bg-[#1c1c1f] transition-shadow duration-600 ease-[ease]"
			style={{
				width: size,
				height: size,
				borderRadius: radius,
				boxShadow: look ? look.outside : glow ? `0 10px 40px -6px ${glow}88` : undefined,
			}}
		>
			<AnimatePresence initial={false}>
				<motion.div
					key={trackKey ?? src ?? "none"}
					className="absolute inset-0 grid place-items-center bg-cover bg-center text-text-faint"
					initial={{ opacity: 0, scale: 1.25, filter: "blur(6px)" }}
					animate={{ opacity: 1, scale: 1, filter: "blur(0px)", transitionEnd: { filter: "none" } }}
					exit={{ opacity: 0 }}
					transition={{ duration: 0.45, ease: [0.2, 0.9, 0.3, 1] }}
					style={
						art.src
							? { backgroundImage: `url("${art.src}")`, imageRendering: art.pixelated ? "pixelated" : undefined }
							: undefined
					}
				>
					{!src && <MusicIcon size={size * 0.5} />}
				</motion.div>
			</AnimatePresence>
			{look && <span className="pointer-events-none absolute inset-0" style={{ boxShadow: look.inside }} />}
		</div>
	);
}
