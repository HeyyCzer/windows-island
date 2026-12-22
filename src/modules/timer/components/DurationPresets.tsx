import { PlayIcon } from "lucide-react";
import { type FormEvent, useState } from "react";
import { cn } from "../../../core/cn";
import { useLocale, useT } from "../../../core/i18n";
import { useIslandTyping } from "../../../core/useIslandTyping";
import { durationLabel, parseMinutes } from "../countdown";

const pill = "h-8 flex-none rounded-2xl bg-white/9 text-[12px] font-bold text-text-dim";

/** Lengths to start with one click, and a field for any other number of minutes. */
export function DurationPresets({
	presets,
	color,
	onPick,
}: {
	/** In ms. */
	presets: number[];
	/** Background of the field's start button. */
	color: string;
	onPick: (ms: number) => void;
}) {
	const t = useT();
	const locale = useLocale();
	const typing = useIslandTyping("duration");
	const [draft, setDraft] = useState("");
	const ms = parseMinutes(draft);
	const invalid = draft.trim() !== "" && ms === null;

	const submit = (e: FormEvent) => {
		e.preventDefault();
		if (ms !== null) onPick(ms);
	};

	return (
		<div className="mt-1 flex flex-wrap items-center gap-1.5" {...typing.props}>
			{presets.map((preset) => (
				<button
					key={preset}
					type="button"
					className={cn(
						pill,
						"px-3 whitespace-nowrap transition-colors duration-150 hover:bg-white/16 hover:text-text",
					)}
					onClick={() => onPick(preset)}
				>
					{durationLabel(preset, locale)}
				</button>
			))}
			<form
				className={cn(
					pill,
					"flex items-center gap-1 pr-1 pl-3 focus-within:shadow-[inset_0_0_0_1.5px_rgba(255,255,255,0.28)]",
					invalid && "focus-within:shadow-[inset_0_0_0_1.5px_var(--color-danger)]",
				)}
				data-no-drag
				onSubmit={submit}
			>
				<input
					inputMode="decimal"
					autoComplete="off"
					maxLength={6}
					className="w-8 bg-transparent text-right text-text outline-none select-text placeholder:text-text-faint"
					placeholder="–"
					title={t("timer.custom")}
					aria-label={t("timer.custom")}
					aria-invalid={invalid}
					value={draft}
					onChange={(e) => setDraft(e.target.value)}
				/>
				<span>{t("timer.minutesUnit")}</span>
				<button
					type="submit"
					title={t("timer.startCustom")}
					disabled={ms === null}
					className="grid size-6 place-items-center rounded-full text-white transition-opacity duration-150 disabled:opacity-30"
					style={{ background: color }}
				>
					<PlayIcon size={10} fill="currentColor" />
				</button>
			</form>
		</div>
	);
}
