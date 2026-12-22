import { useLocale, useT } from "../../core/i18n";
import { durationLabel } from "../timer/countdown";
import { useFocusLengths } from "./settings";
import type { FocusState } from "./types";

/** What the end of a phase says, and its two ways on; shared by the alert and the panel. */
export function useEndText(state: FocusState) {
	const t = useT();
	const locale = useLocale();
	const { focusMs, breakMs } = useFocusLengths();
	const focusLabel = t("focus.start", { time: durationLabel(focusMs, locale) });
	const breakLabel = t("focus.startBreak", { time: durationLabel(breakMs, locale) });
	if (state.phase === "break")
		return { title: t("focus.breakDone"), subtitle: t("focus.breakDoneDesc"), focusLabel, breakLabel };
	const subtitle =
		state.held === 0
			? t("focus.doneDesc")
			: state.held === 1
				? t("focus.heldOne")
				: t("focus.heldMany", { n: state.held });
	return { title: t("focus.done"), subtitle, focusLabel, breakLabel };
}
