import type { ReactNode } from "react";
import type { ModuleView } from "../../../core/types";
import type { Countdown } from "../countdown";
import { Ring } from "./Ring";
import { TimeLeft } from "./TimeLeft";

/** The compact island of a countdown: its ring and the time left. */
export function countdownCompact(countdown: Countdown, color: string, glyph: ReactNode): ModuleView["compact"] {
	return {
		left: (
			<Ring countdown={countdown} color={color} size={24} stroke={2.5}>
				{glyph}
			</Ring>
		),
		right: <TimeLeft countdown={countdown} color={color} className="pr-0.5 text-[13px] font-[650]" />,
		width: 170,
	};
}
