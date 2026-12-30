import { useLocale } from "../../../core/i18n";
import { useNow } from "../../ai-agents/common/format";
import { untilLabel, whenLabel } from "../reminders";

/** "14:30 · in 10 min". Ticks on its own, so nothing around it re-renders. */
export function WhenText({ at }: { at: number }) {
	const locale = useLocale();
	const now = useNow(10_000);
	const until = untilLabel(at, now, locale);
	return (
		<>
			{whenLabel(at, now, locale)}
			{until && ` · ${until}`}
		</>
	);
}
