import { AlertButton, AlertIcon, AlertText } from "../../../components/island/alert";
import { providerAction } from "../../../core/bridge";
import { useT } from "../../../core/i18n";
import { useEndText } from "../text";
import { FOCUS_PROVIDER, type FocusState, PHASE_COLORS } from "../types";
import { PhaseIcon } from "./PhaseIcon";

/** A session or a break is over: go on to the other one, or leave it at that. */
export function FocusAlert({ state }: { state: FocusState }) {
	const t = useT();
	const text = useEndText(state);
	const onBreak = state.phase === "break";
	return (
		<>
			<AlertIcon background={PHASE_COLORS[state.phase].fill}>
				<PhaseIcon phase={state.phase} size={19} />
			</AlertIcon>
			<AlertText title={text.title} subtitle={text.subtitle} />
			<AlertButton onClick={() => providerAction(FOCUS_PROVIDER, "dismiss")}>{t("timer.ok")}</AlertButton>
			<AlertButton
				color={PHASE_COLORS[onBreak ? "focus" : "break"].fill}
				onClick={() => providerAction(FOCUS_PROVIDER, onBreak ? "start" : "startBreak")}
			>
				{onBreak ? text.focusLabel : text.breakLabel}
			</AlertButton>
		</>
	);
}
