import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "../../../core/cn";
import { useSetting } from "../../../core/settings";
import { type MusicState, useLivePosition } from "../hooks/useMusic";
import { type LyricLine, lineAt } from "../lyrics";
import { lyricsOffset } from "../settings";

/** Lines show up this much early (ms), before the user's own adjustment: reading takes a moment. */
const LEAD_MS = 250;

/**
 * The lyric line being sung, sliding up as it changes. Before the first
 * line, in a break, or without lyrics, `fallback` shows instead. Keeps its own
 * clock, so the rest of the island doesn't re-render with it.
 */
export function CurrentLyric({
	music,
	lines,
	fallback,
	className,
}: {
	music: MusicState;
	lines: LyricLine[] | null;
	fallback: ReactNode;
	className?: string;
}) {
	const position = useLivePosition(lines ? music : undefined);
	const offset = useSetting(lyricsOffset);
	const index = lines ? lineAt(lines, position + LEAD_MS + offset) : -1;
	const text = index >= 0 ? lines?.[index].text : "";
	if (!text) return <>{fallback}</>;
	return (
		<span className="relative block min-w-0 overflow-hidden">
			<AnimatePresence mode="popLayout" initial={false}>
				<motion.span
					key={index}
					className={cn("block truncate", className)}
					initial={{ opacity: 0, y: "60%" }}
					animate={{ opacity: 1, y: 0 }}
					exit={{ opacity: 0, y: "-60%" }}
					transition={{ duration: 0.22, ease: "easeOut" }}
					title={text}
				>
					{text}
				</motion.span>
			</AnimatePresence>
		</span>
	);
}
