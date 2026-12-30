import { useEffect, useState } from "react";
import { Row } from "../../../components/ui/card";
import { NumberField, Segmented } from "../../../components/ui/form";
import { useT } from "../../../core/i18n";
import { type SettingDef, setSetting, useSetting } from "../../../core/settings";
import { ToggleRow } from "../../../settings/components/Toggle";
import { type LyricsPlace, lyricsMaxGap, lyricsOffset, lyricsPlace, lyricsSplit } from "../settings";

/** The furthest the lines can be moved, either way (ms). */
const MAX_OFFSET = 10_000;
/** The largest length difference that can be accepted (s). */
const MAX_GAP = 60;

/** Options of the synced lyrics, under their switch: where the lyric line shows, what happens to a long one, its timing, and how closely the lyrics must match the track. */
export function LyricsSettings() {
	const t = useT();
	const place = useSetting(lyricsPlace);
	const split = useSetting(lyricsSplit);
	return (
		<>
			<Row label={t("music.lyrics.place.label")} desc={t("music.lyrics.place.desc")}>
				<Segmented<LyricsPlace>
					value={place}
					onChange={(v) => setSetting(lyricsPlace, v)}
					options={[
						{ value: "both", label: t("music.lyrics.place.both") },
						{ value: "compact", label: t("music.lyrics.place.compact") },
						{ value: "expanded", label: t("music.lyrics.place.expanded") },
					]}
				/>
			</Row>
			<ToggleRow def={lyricsSplit} value={split} />
			<NumberRow def={lyricsOffset} unit="ms" min={-MAX_OFFSET} max={MAX_OFFSET} step={100} />
			<NumberRow def={lyricsMaxGap} unit="s" min={lyricsMaxGap.default} max={MAX_GAP} step={1} />
		</>
	);
}

/** A whole number typed in, saved on Enter or when leaving the field. */
function NumberRow({
	def,
	unit,
	min,
	max,
	step,
}: {
	def: SettingDef<number>;
	unit: string;
	min: number;
	max: number;
	step: number;
}) {
	const t = useT();
	const value = useSetting(def);
	const [draft, setDraft] = useState(String(value));
	useEffect(() => setDraft(String(value)), [value]);
	const commit = () => {
		const n = Math.round(Number(draft));
		if (draft.trim() && n >= min && n <= max) setSetting(def, n);
		else setDraft(String(value));
	};
	return (
		<Row label={t(def.label)} desc={def.description && t(def.description)}>
			<NumberField
				unit={unit}
				min={min}
				max={max}
				step={step}
				value={draft}
				aria-label={t(def.label)}
				onChange={(e) => setDraft(e.target.value)}
				onBlur={commit}
				onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
			/>
		</Row>
	);
}
