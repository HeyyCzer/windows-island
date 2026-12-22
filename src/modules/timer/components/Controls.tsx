import { PauseIcon, PlayIcon, PlusIcon, SquareIcon } from "lucide-react";
import type { ReactNode } from "react";
import { providerAction } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { useLocale, useT } from "../../../core/i18n";
import { type Countdown, durationLabel } from "../countdown";

/** Rounded text button of the countdown panels; `color` fills it (the main action). */
export function PanelButton({
	children,
	onClick,
	color,
	className,
}: {
	children: ReactNode;
	onClick: () => void;
	color?: string;
	className?: string;
}) {
	return (
		<button
			type="button"
			className={cn(
				"flex h-8 flex-none items-center justify-center gap-1.5 rounded-2xl px-3.25 text-[12px] font-bold whitespace-nowrap transition-[filter,background] duration-150 hover:brightness-114",
				color ? "text-white" : "bg-white/9 text-text-dim",
				className,
			)}
			style={{ background: color }}
			onClick={onClick}
		>
			{children}
		</button>
	);
}

/** Pause or resume, more time, and stop, for a countdown under way. */
export function Controls({
	provider,
	countdown,
	addMs,
	color,
}: {
	/** Provider the actions go to. */
	provider: string;
	countdown: Countdown;
	/** What the "+" button adds. */
	addMs: number;
	color: string;
}) {
	const t = useT();
	const locale = useLocale();
	const paused = countdown.status === "paused";
	return (
		<div className="flex flex-none gap-1.75">
			{/* Refused past 24 hours: the time just stays as it is. */}
			<PanelButton onClick={() => providerAction(provider, "add", { ms: addMs }).catch(() => {})}>
				<PlusIcon size={13} strokeWidth={2.6} className="-mr-0.5" />
				{durationLabel(addMs, locale)}
			</PanelButton>
			<PanelButton onClick={() => providerAction(provider, "stop")}>
				<SquareIcon size={11} fill="currentColor" />
				{t("timer.stop")}
			</PanelButton>
			<PanelButton color={color} onClick={() => providerAction(provider, paused ? "resume" : "pause")}>
				{paused ? <PlayIcon size={12} fill="currentColor" /> : <PauseIcon size={12} fill="currentColor" />}
				{t(paused ? "timer.resume" : "timer.pause")}
			</PanelButton>
		</div>
	);
}
