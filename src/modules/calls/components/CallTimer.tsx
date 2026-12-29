import { useNow } from "../../ai-agents/common/format";
import { formatDuration } from "../types";

/** Time on the call, ticking every second (only this re-renders). */
export function CallTimer({ startedAt, className }: { startedAt: number; className?: string }) {
	const now = useNow(1000);
	return <span className={className}>{formatDuration(now - startedAt)}</span>;
}
