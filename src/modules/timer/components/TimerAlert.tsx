import { TimerIcon } from "lucide-react";
import { AlertButton, AlertIcon, AlertText } from "../../../components/island/alert";
import { providerAction } from "../../../core/bridge";
import { useLocale, useT } from "../../../core/i18n";
import { type Countdown, durationLabel } from "../countdown";
import { TIMER_FILL, TIMER_PROVIDER } from "../types";

/** The time is up: start it again, or done with it. */
export function TimerAlert({ countdown }: { countdown: Countdown }) {
	const t = useT();
	const locale = useLocale();
	return (
		<>
			<AlertIcon background={TIMER_FILL}>
				<TimerIcon size={19} />
			</AlertIcon>
			<AlertText
				title={t("timer.done")}
				subtitle={t("timer.doneDesc", { time: durationLabel(countdown.totalMs, locale) })}
			/>
			<AlertButton onClick={() => providerAction(TIMER_PROVIDER, "restart")}>{t("timer.restart")}</AlertButton>
			<AlertButton color={TIMER_FILL} onClick={() => providerAction(TIMER_PROVIDER, "dismiss")}>
				{t("timer.ok")}
			</AlertButton>
		</>
	);
}
