import { CheckIcon, RotateCcwIcon, TimerIcon } from "lucide-react";
import { providerAction } from "../../../core/bridge";
import { useLocale, useT } from "../../../core/i18n";
import { type Countdown, durationLabel, MINUTE } from "../countdown";
import { TIMER_FILL, TIMER_ORANGE, TIMER_PROVIDER } from "../types";
import { PanelButton } from "./Controls";
import { DurationPresets } from "./DurationPresets";
import { PanelLayout, PanelTile, RunningPanel } from "./PanelLayout";

const PRESETS = [1, 5, 10, 15, 30, 60].map((n) => n * MINUTE);

export function TimerPanel({ countdown }: { countdown: Countdown }) {
	const t = useT();
	const locale = useLocale();
	const tile = (
		<PanelTile color={TIMER_ORANGE}>
			<TimerIcon size={21} />
		</PanelTile>
	);

	if (countdown.status === "idle")
		return (
			<PanelLayout lead={tile} label={t("timer.set")}>
				<DurationPresets
					presets={PRESETS}
					color={TIMER_FILL}
					onPick={(ms) => providerAction(TIMER_PROVIDER, "start", { ms })}
				/>
			</PanelLayout>
		);

	if (countdown.status === "done")
		return (
			<PanelLayout
				lead={tile}
				label={t("timer.title")}
				actions={
					<div className="flex flex-none gap-1.75">
						<PanelButton onClick={() => providerAction(TIMER_PROVIDER, "restart")}>
							<RotateCcwIcon size={12} strokeWidth={2.6} />
							{t("timer.restart")}
						</PanelButton>
						<PanelButton color={TIMER_FILL} onClick={() => providerAction(TIMER_PROVIDER, "dismiss")}>
							<CheckIcon size={13} strokeWidth={2.8} />
							{t("timer.ok")}
						</PanelButton>
					</div>
				}
			>
				<strong className="text-[18px]/[1.25]">{t("timer.done")}</strong>
				<span className="truncate text-[12px] text-text-dim">
					{t("timer.doneDesc", { time: durationLabel(countdown.totalMs, locale) })}
				</span>
			</PanelLayout>
		);

	return (
		<RunningPanel
			provider={TIMER_PROVIDER}
			countdown={countdown}
			color={TIMER_ORANGE}
			fill={TIMER_FILL}
			icon={<TimerIcon size={22} />}
			label={t("timer.title")}
			addMs={MINUTE}
		/>
	);
}
