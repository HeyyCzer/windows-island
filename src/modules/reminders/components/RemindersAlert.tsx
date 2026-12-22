import { BellRingIcon } from "lucide-react";
import { useRef } from "react";
import { AlertButton, AlertIcon, AlertText } from "../../../components/island/alert";
import { DOUBLE_CLICK_MS } from "../../../components/island/alertGuard";
import { providerAction } from "../../../core/bridge";
import { useT } from "../../../core/i18n";
import { REMINDERS_PINK_FILL, REMINDERS_PROVIDER, type Reminder } from "../reminders";
import { WhenText } from "./WhenText";

/** A due reminder as a one-line alert. `more`: how many others are waiting. */
export function RemindersAlert({ reminder, more, snooze }: { reminder: Reminder; more: number; snooze: number }) {
	const t = useT();
	// The next reminder takes the place of an answered one: a double click must not answer both.
	// (Another module's alert: see `AlertRow`.)
	const answeredAt = useRef(0);
	const answer = (action: string, payload: object) => {
		if (Date.now() - answeredAt.current < DOUBLE_CLICK_MS) return;
		answeredAt.current = Date.now();
		// Refused only if it's gone already; the next state clears the alert then.
		providerAction(REMINDERS_PROVIDER, action, { id: reminder.id, ...payload }).catch(() => {});
	};
	return (
		<>
			<AlertIcon background={REMINDERS_PINK_FILL}>
				<BellRingIcon size={18} />
			</AlertIcon>
			<AlertText
				title={<span title={reminder.text}>{reminder.text}</span>}
				subtitle={
					<>
						<WhenText at={reminder.at} />
						{more > 0 && ` · ${t("reminders.more", { n: more })}`}
					</>
				}
			/>
			<AlertButton
				title={t("reminders.snooze.for", { n: snooze })}
				onClick={() => answer("snooze", { minutes: snooze })}
			>
				{t("reminders.snooze.action")}
			</AlertButton>
			<AlertButton color={REMINDERS_PINK_FILL} onClick={() => answer("done", {})}>
				{t("reminders.done")}
			</AlertButton>
		</>
	);
}
