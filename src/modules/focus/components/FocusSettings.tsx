import { useEffect, useState } from "react";
import { Row } from "../../../components/ui/card";
import { NumberField } from "../../../components/ui/form";
import { useT } from "../../../core/i18n";
import { type SettingDef, setSetting, useSetting } from "../../../core/settings";
import { SoundRow } from "../../timer/components/SoundRow";
import { MAX_MS, MINUTE } from "../../timer/countdown";
import { breakMinutes, focusMinutes, focusSound, focusSoundVolume } from "../settings";
import { FOCUS_PROVIDER } from "../types";

const MAX_MINUTES = MAX_MS / MINUTE;

/** Session and break lengths, and the sound at the end of each. */
export function FocusSettings() {
	return (
		<>
			<MinutesRow def={focusMinutes} />
			<MinutesRow def={breakMinutes} />
			<SoundRow provider={FOCUS_PROVIDER} sound={focusSound} volume={focusSoundVolume} />
		</>
	);
}

/** Any whole number of minutes; saved on leaving the field, put back when it isn't one. */
function MinutesRow({ def }: { def: SettingDef<number> }) {
	const t = useT();
	const value = useSetting(def);
	const [draft, setDraft] = useState(String(value));
	useEffect(() => setDraft(String(value)), [value]);
	const commit = () => {
		const n = Math.round(Number(draft));
		if (n >= 1 && n <= MAX_MINUTES) setSetting(def, n);
		else setDraft(String(value));
	};
	return (
		<Row label={t(def.label)} desc={def.description && t(def.description)}>
			<NumberField
				unit={t("timer.minutesUnit")}
				min={1}
				max={MAX_MINUTES}
				step={1}
				value={draft}
				aria-label={t(def.label)}
				onChange={(e) => setDraft(e.target.value)}
				onBlur={commit}
				onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
			/>
		</Row>
	);
}
