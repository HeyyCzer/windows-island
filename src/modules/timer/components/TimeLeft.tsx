import { cn } from "../../../core/cn";
import { type Countdown, clockLabel } from "../countdown";
import { useRemaining } from "../useRemaining";

/** The time left as "4:59"; the only thing that re-renders each second. */
export function TimeLeft({
	countdown,
	color,
	className,
}: {
	countdown: Countdown;
	color?: string;
	className?: string;
}) {
	return (
		<span
			className={cn("whitespace-nowrap tabular-nums", countdown.status === "paused" && "opacity-55", className)}
			style={{ color }}
		>
			{clockLabel(useRemaining(countdown))}
		</span>
	);
}
