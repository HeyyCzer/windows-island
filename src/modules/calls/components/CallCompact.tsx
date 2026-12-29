import { MicIcon, MicOffIcon } from "lucide-react";
import { Badge } from "../../../components/Glyph";
import { Marquee } from "../../../components/Marquee";
import { CALL_GREEN, type Call, MUTED_RED } from "../types";
import { CallTimer } from "./CallTimer";

/** Left slot of the call pill: the app's icon and name (+ how many other calls). */
export function CallCompactLeft({ call, more }: { call: Call; more: number }) {
	return (
		<>
			<Badge icon="mic" image={call.icon} color={CALL_GREEN} size={24} glyphSize={12} />
			<Marquee text={more > 0 ? `${call.app} +${more}` : call.app} className="max-w-37.5 text-[13px] font-semibold" />
		</>
	);
}

/** Right slot: the microphone (red when muted) and the time on the call. */
export function CallCompactRight({ call, muted }: { call: Call; muted: boolean }) {
	const Mic = muted ? MicOffIcon : MicIcon;
	return (
		<span
			className="flex items-center gap-1.25 text-[13px] font-semibold tabular-nums"
			style={{ color: muted ? MUTED_RED : CALL_GREEN }}
		>
			<Mic size={12} />
			<CallTimer startedAt={call.startedAt} />
		</span>
	);
}
