import type { ReactNode } from "react";
import { cn } from "../../../core/cn";
import { type Countdown, progress } from "../countdown";
import { useRemaining } from "../useRemaining";

/** A ring that empties as the time runs out, with an optional glyph in the middle. */
export function Ring({
	countdown,
	color,
	size,
	stroke,
	children,
}: {
	countdown: Countdown;
	color: string;
	/** Outer diameter in px. */
	size: number;
	/** Line width in px. */
	stroke: number;
	children?: ReactNode;
}) {
	useRemaining(countdown);
	const left = progress(countdown, Date.now());
	const r = (size - stroke) / 2;
	return (
		<span
			className={cn("relative grid flex-none place-items-center", countdown.status === "paused" && "opacity-55")}
			style={{ width: size, height: size, color }}
		>
			<svg aria-hidden="true" className="absolute inset-0 -rotate-90" width={size} height={size}>
				<circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth={stroke} />
				<circle
					cx={size / 2}
					cy={size / 2}
					r={r}
					fill="none"
					stroke="currentColor"
					strokeWidth={stroke}
					strokeLinecap="round"
					pathLength={1}
					// Empty, a round cap would still leave a dot.
					strokeOpacity={left > 0 ? 1 : 0}
					strokeDasharray={1}
					strokeDashoffset={1 - left}
					className="transition-[stroke-dashoffset] duration-1000 ease-linear"
				/>
			</svg>
			{children}
		</span>
	);
}
