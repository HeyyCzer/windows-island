import { AnimatePresence, motion } from "motion/react";
import { type ReactNode, useRef } from "react";
import { cn } from "../../../core/cn";
import { useSetting } from "../../../core/settings";
import { useLineParts } from "../hooks/useLineParts";
import { type MusicState, useLivePosition } from "../hooks/useMusic";
import { type LyricLine, lineAt, partAt } from "../lyrics";
import { lyricsOffset, lyricsSplit } from "../settings";

/** Lines show up this much early (ms), before the user's own adjustment: reading takes a moment. */
const LEAD_MS = 250;

/**
 * The lyric line being sung, sliding up as it changes. A line that doesn't
 * fit shows in parts, one after the other, or cut off if the user turned that
 * off. Before the first line, in a break, or without lyrics, `fallback` shows
 * instead. Keeps its own clock, so the rest of the island doesn't re-render
 * with it.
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
	const now = position + LEAD_MS + offset;
	const index = lines ? lineAt(lines, now) : -1;
	const line = index >= 0 ? lines?.[index] : undefined;
	const text = line?.text ?? "";
	const sizer = useRef<HTMLSpanElement>(null);
	const parts = useLineParts(text, sizer, useSetting(lyricsSplit));
	if (!line || !text) return <>{fallback}</>;
	const end = lines?.[index + 1]?.ms ?? Number.POSITIVE_INFINITY;
	const part = partAt(parts, now - line.ms, end - line.ms);
	return (
		<span className="relative block min-w-0 overflow-hidden">
			{/* The whole line, unseen: keeps the width the same from one part to the next. */}
			<span ref={sizer} aria-hidden className={cn("invisible block h-0 overflow-hidden whitespace-nowrap", className)}>
				{text}
			</span>
			<AnimatePresence mode="popLayout" initial={false}>
				<motion.span
					key={`${index}:${part}`}
					className={cn("block truncate", className)}
					initial={{ opacity: 0, y: "60%" }}
					animate={{ opacity: 1, y: 0 }}
					exit={{ opacity: 0, y: "-60%" }}
					transition={{ duration: 0.22, ease: "easeOut" }}
					title={text}
				>
					{parts[part]}
				</motion.span>
			</AnimatePresence>
		</span>
	);
}
