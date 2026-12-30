import { PauseIcon, PlayIcon, SkipBackIcon, SkipForwardIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { usePixelStyle } from "../../../core/appearance";
import { cn } from "../../../core/cn";
import { type MusicState, musicAction } from "../hooks/useMusic";
import { PixelGlyph } from "./PixelGlyph";

export function Controls({ music }: { music: MusicState }) {
	const pixel = usePixelStyle();
	return (
		<div className="flex items-center gap-3.5 pixel:gap-2">
			<CtrlButton disabled={!music.canPrevious} onClick={() => musicAction("previous")}>
				{pixel ? <PixelGlyph name="previous" size={16} /> : <SkipBackIcon size={20} fill="currentColor" />}
			</CtrlButton>
			<CtrlButton big onClick={() => musicAction("toggle")}>
				<AnimatePresence mode="popLayout" initial={false}>
					<motion.span
						key={music.playing ? "pause" : "play"}
						initial={{ scale: 0.4, opacity: 0, rotate: -30 }}
						animate={{ scale: 1, opacity: 1, rotate: 0 }}
						exit={{ scale: 0.4, opacity: 0, rotate: 30 }}
						transition={{ type: "spring", stiffness: 500, damping: 28 }}
						style={{ display: "grid" }}
					>
						{pixel ? (
							<PixelGlyph name={music.playing ? "pause" : "play"} size={16} />
						) : music.playing ? (
							<PauseIcon size={26} fill="currentColor" />
						) : (
							<PlayIcon size={26} fill="currentColor" />
						)}
					</motion.span>
				</AnimatePresence>
			</CtrlButton>
			<CtrlButton disabled={!music.canNext} onClick={() => musicAction("next")}>
				{pixel ? <PixelGlyph name="next" size={16} /> : <SkipForwardIcon size={20} fill="currentColor" />}
			</CtrlButton>
		</div>
	);
}

function CtrlButton({
	children,
	onClick,
	disabled,
	big,
}: {
	children: ReactNode;
	onClick: () => void;
	disabled?: boolean;
	big?: boolean;
}) {
	const pixel = usePixelStyle();
	return (
		<motion.button
			className={cn(
				"grid size-9 place-items-center rounded-full text-text transition-[background,opacity] duration-200 hover:bg-white/10 disabled:pointer-events-none disabled:opacity-30 pixel:pixel-raised pixel:size-7",
				big && "size-10.5 pixel:size-9",
			)}
			disabled={disabled}
			// Pixel style: a key that goes down, since scaling would blur its pixels.
			whileHover={pixel ? undefined : { scale: 1.08 }}
			whileTap={pixel ? { y: 2 } : { scale: 0.86 }}
			transition={{ type: "spring", stiffness: 600, damping: 22 }}
			onClick={(e) => {
				e.stopPropagation();
				onClick();
			}}
		>
			{children}
		</motion.button>
	);
}
