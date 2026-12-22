import type { ReactNode } from "react";
import { SectionLabel } from "../../../components/ui/text";
import { useT } from "../../../core/i18n";
import type { Countdown } from "../countdown";
import { Controls } from "./Controls";
import { Ring } from "./Ring";
import { TimeLeft } from "./TimeLeft";

/** Size of the countdown modules' panels (px). */
export const PANEL_SIZE = { width: 640, height: 128 };

/** The row every state of a countdown panel shares: a glyph, a labelled middle and actions on the right. */
export function PanelLayout({
	lead,
	label,
	children,
	actions,
}: {
	lead: ReactNode;
	label: ReactNode;
	children: ReactNode;
	actions?: ReactNode;
}) {
	return (
		<div className="flex h-full items-center gap-3.5 px-2.5" onClick={(e) => e.stopPropagation()}>
			{lead}
			<div className="flex min-w-0 flex-1 flex-col gap-0.5">
				<SectionLabel size="sm">{label}</SectionLabel>
				{children}
			</div>
			{actions}
		</div>
	);
}

/** The module's glyph in a tinted square, where the ring sits once it runs. */
export function PanelTile({ color, children }: { color: string; children: ReactNode }) {
	return (
		<span
			className="grid size-11.5 flex-none place-items-center rounded-2xl"
			style={{ color, background: `color-mix(in srgb, ${color} 15%, transparent)` }}
		>
			{children}
		</span>
	);
}

/** A countdown under way or paused: ring, time left, an optional note, and its controls. */
export function RunningPanel({
	provider,
	countdown,
	color,
	fill,
	icon,
	label,
	note,
	addMs,
}: {
	provider: string;
	countdown: Countdown;
	color: string;
	/** Background of the main button. */
	fill: string;
	icon: ReactNode;
	label: string;
	note?: ReactNode;
	addMs: number;
}) {
	const t = useT();
	return (
		<PanelLayout
			lead={
				<Ring countdown={countdown} color={color} size={68} stroke={5}>
					{icon}
				</Ring>
			}
			label={countdown.status === "paused" ? t("timer.paused", { name: label }) : label}
			actions={<Controls provider={provider} countdown={countdown} addMs={addMs} color={fill} />}
		>
			<TimeLeft countdown={countdown} className="text-[28px]/[1.15] font-[650] tracking-[-0.01em]" />
			{note && <span className="truncate text-[12px] text-text-dim">{note}</span>}
		</PanelLayout>
	);
}
