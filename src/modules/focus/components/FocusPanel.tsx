import { BellOffIcon, CoffeeIcon, PlayIcon } from "lucide-react";
import { providerAction } from "../../../core/bridge";
import { useLocale, useT } from "../../../core/i18n";
import { PanelButton } from "../../timer/components/Controls";
import { DurationPresets } from "../../timer/components/DurationPresets";
import { PanelLayout, PanelTile, RunningPanel } from "../../timer/components/PanelLayout";
import { durationLabel, MINUTE } from "../../timer/countdown";
import { useFocusLengths } from "../settings";
import { useEndText } from "../text";
import { FOCUS_PROVIDER, type FocusState, PHASE_COLORS } from "../types";
import { PhaseIcon } from "./PhaseIcon";

const PRESETS = [15, 25, 45, 60].map((n) => n * MINUTE);

export function FocusPanel({ state }: { state: FocusState }) {
	if (state.status === "idle") return <Idle />;
	if (state.status === "done") return <Done state={state} />;
	return <Running state={state} />;
}

function Idle() {
	const t = useT();
	const locale = useLocale();
	const { focusMs, breakMs } = useFocusLengths();
	return (
		<PanelLayout
			lead={
				<PanelTile color={PHASE_COLORS.focus.color}>
					<PhaseIcon phase="focus" size={21} />
				</PanelTile>
			}
			label={t("focus.set")}
			actions={
				<div className="flex flex-none flex-col gap-1.5">
					<PanelButton color={PHASE_COLORS.focus.fill} onClick={() => providerAction(FOCUS_PROVIDER, "start")}>
						<PlayIcon size={12} fill="currentColor" />
						{t("focus.start", { time: durationLabel(focusMs, locale) })}
					</PanelButton>
					<PanelButton onClick={() => providerAction(FOCUS_PROVIDER, "startBreak")}>
						<CoffeeIcon size={13} />
						{t("focus.startBreak", { time: durationLabel(breakMs, locale) })}
					</PanelButton>
				</div>
			}
		>
			<DurationPresets
				// The usual length has the big button already.
				presets={PRESETS.filter((ms) => ms !== focusMs)}
				color={PHASE_COLORS.focus.fill}
				onPick={(ms) => providerAction(FOCUS_PROVIDER, "start", { ms })}
			/>
		</PanelLayout>
	);
}

function Running({ state }: { state: FocusState }) {
	const t = useT();
	const { color, fill } = PHASE_COLORS[state.phase];
	const note = state.holding && (
		<span className="flex items-center gap-1.25" title={t("focus.holding")}>
			<BellOffIcon size={12} className="flex-none" />
			<span className="truncate">
				{state.held > 0 ? t("focus.holdingCount", { n: state.held }) : t("focus.holding")}
			</span>
		</span>
	);
	return (
		<RunningPanel
			provider={FOCUS_PROVIDER}
			countdown={state}
			color={color}
			fill={fill}
			icon={<PhaseIcon phase={state.phase} size={22} />}
			label={t(state.phase === "break" ? "focus.break" : "focus.title")}
			note={note}
			addMs={5 * MINUTE}
		/>
	);
}

function Done({ state }: { state: FocusState }) {
	const t = useT();
	const text = useEndText(state);
	const onBreak = state.phase === "break";
	return (
		<PanelLayout
			lead={
				<PanelTile color={PHASE_COLORS[state.phase].color}>
					<PhaseIcon phase={state.phase} size={21} />
				</PanelTile>
			}
			label={t(onBreak ? "focus.break" : "focus.title")}
			actions={
				<div className="flex flex-none gap-1.75">
					<PanelButton onClick={() => providerAction(FOCUS_PROVIDER, "dismiss")}>{t("timer.ok")}</PanelButton>
					<PanelButton
						color={PHASE_COLORS[onBreak ? "focus" : "break"].fill}
						onClick={() => providerAction(FOCUS_PROVIDER, onBreak ? "start" : "startBreak")}
					>
						{onBreak ? text.focusLabel : text.breakLabel}
					</PanelButton>
				</div>
			}
		>
			<strong className="truncate text-[18px]/[1.25]">{text.title}</strong>
			<span className="truncate text-[12px] text-text-dim">{text.subtitle}</span>
		</PanelLayout>
	);
}
