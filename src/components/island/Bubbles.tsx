import { AnimatePresence, motion, type Transition } from "motion/react";
import type { ReactNode } from "react";
import { tv } from "tailwind-variants";
import { cn } from "../../core/cn";
import type { ModuleEntry } from "../../core/types";
import { GlassProbes } from "./GlassProbes";
import { PIXEL, pixelDepth, pixelShape } from "./pixel";

interface BubbleProps {
	transition: Transition;
	/** The rim drawn around each bubble (Windows Island style). */
	rim: ReactNode;
	/** Pixel style: a square with stepped corners. */
	pixel: boolean;
	/** In the taskbar: flat like its buttons instead of a black disc. */
	flat: boolean;
	onOpen: (moduleId: string) => void;
}

/** Modules with an `ambient` glyph, as bubbles left of the resting island. */
export function AmbientBubbles({
	entries,
	visible,
	shrunk,
	...bubble
}: BubbleProps & { entries: ModuleEntry[]; visible: boolean; shrunk: boolean }) {
	return (
		<div
			className={cn(
				"pointer-events-none absolute top-0 right-[calc(100%+10px)] flex flex-row-reverse gap-2",
				bubble.pixel && "top-[clamp(0px,50%-20px,8px)]",
			)}
		>
			<AnimatePresence>
				{visible &&
					entries
						.filter((e) => e.view.ambient)
						.map(({ module, view }) => (
							<Bubble key={module.id} id={module.id} ambient from={40} scale={shrunk ? 0.84 : 1} layout {...bubble}>
								{view.ambient}
							</Bubble>
						))}
			</AnimatePresence>
		</div>
	);
}

/** The second busiest module, as a bubble right of the compact island. */
export function SecondaryBubble({ entry, ...bubble }: BubbleProps & { entry: ModuleEntry | undefined }) {
	return (
		<AnimatePresence>
			{entry && (
				<Bubble key={entry.module.id} id={entry.module.id} from={-40} {...bubble}>
					{entry.view.icon}
				</Bubble>
			)}
		</AnimatePresence>
	);
}

const bubble = tv({
	base: "absolute isolate top-0 left-[calc(100%+10px)] grid size-9.5 place-items-center rounded-full bg-island shadow-[0_10px_24px_-12px_rgba(0,0,0,0.7)]",
	variants: {
		ambient: { true: "pointer-events-auto relative left-auto flex-none origin-top" },
		flat: { true: "rounded-md bg-transparent shadow-none transition-[background-color] duration-200 hover:bg-white/8" },
		// A module's pill may be taller than the bubbles: they stay centered on it.
		pixel: { true: "top-[clamp(0px,50%-20px,8px)] size-10 rounded-none bg-transparent shadow-none" },
	},
	compoundVariants: [{ ambient: true, pixel: true, class: "top-0" }],
});

/** Corner depth of a bubble in the Pixel style (10 pixels across). */
export const BUBBLE_DEPTH = pixelDepth(10 * PIXEL);

function Bubble({
	id,
	ambient,
	from,
	scale = 1,
	layout,
	transition,
	rim,
	pixel,
	flat,
	onOpen,
	children,
}: BubbleProps & {
	id: string;
	/** In the row of persistent bubbles, rather than placed right of the island. */
	ambient?: boolean;
	/** Horizontal offset it slides in from and out to. */
	from: number;
	scale?: number;
	layout?: boolean;
	children: ReactNode;
}) {
	return (
		<motion.button
			className={bubble({ ambient, flat, pixel })}
			data-pixel={pixel ? BUBBLE_DEPTH : undefined}
			data-hit
			data-glass
			// `data-docked`: badges inside move to the top (`in-data-docked:`), as on taskbar buttons.
			{...(flat ? { "data-glass-off": true, "data-docked": true } : {})}
			layout={layout}
			initial={{ opacity: 0, scale: 0.3, x: from }}
			animate={{ opacity: 1, scale, x: 0 }}
			exit={{ opacity: 0, scale: 0.3, x: from }}
			transition={transition}
			onClick={(e) => {
				e.stopPropagation();
				onOpen(id);
			}}
		>
			{/* Only the glass is clipped to the steps: badges hang over the bubble's corner. */}
			{pixel && !flat && (
				<span className="absolute inset-0 -z-1 bg-island" style={{ clipPath: pixelShape(BUBBLE_DEPTH) }} />
			)}
			{children}
			{!flat && rim}
			<GlassProbes />
		</motion.button>
	);
}
