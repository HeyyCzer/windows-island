import { CheckIcon, PlusIcon, XIcon } from "lucide-react";
import { type FormEvent, type RefObject, useRef, useState } from "react";
import { IconButton } from "../../../components/ui/button";
import { useT } from "../../../core/i18n";
import { addDays, MAX_TITLE, type Priority } from "../tasks";
import { ChoiceChip, DateTimeInput, keepFocus, leaveDateFields, textBar, textField } from "./fields";
import { PriorityButton } from "./Priority";

export interface TaskDraft {
	title: string;
	/** `YYYY-MM-DD`, or empty for no date. */
	due: string;
	priority: Priority;
}

/** Title, date and priority of a task: the quick add at the top, and a row being edited (`onCancel`). */
export function TaskForm({
	draft,
	onChange,
	onSubmit,
	onCancel,
	today,
	inputRef,
	failed,
}: {
	draft: TaskDraft;
	onChange: (draft: TaskDraft) => void;
	onSubmit: () => void;
	onCancel?: () => void;
	today: string;
	inputRef?: RefObject<HTMLInputElement | null>;
	/** The last change wasn't saved. */
	failed?: boolean;
}) {
	const t = useT();
	const ownRef = useRef<HTMLInputElement>(null);
	const title = inputRef ?? ownRef;
	const [badDate, setBadDate] = useState(false);
	// A half-typed date has no value to reset: a new field drops it.
	const [dateKey, setDateKey] = useState(0);

	const setDue = (due: string) => {
		setBadDate(false);
		onChange({ ...draft, due });
	};
	const pickDue = (due: string) => {
		leaveDateFields(title.current);
		setDateKey((k) => k + 1);
		setDue(due);
	};
	const submit = (e: FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		if (!draft.title.trim()) return;
		// Half-typed, or a year out of range.
		if (!e.currentTarget.checkValidity()) return setBadDate(true);
		setBadDate(false);
		onSubmit();
	};

	const choices = [
		{ label: t("tasks.today"), due: today },
		{ label: t("tasks.tomorrow"), due: addDays(today, 1) },
		{ label: t("tasks.nextWeek"), due: addDays(today, 7) },
	];

	return (
		<form
			className="flex flex-none flex-col gap-1.5"
			noValidate
			data-no-drag
			onSubmit={submit}
			onKeyDown={(e) => {
				if (e.key !== "Escape" || !onCancel || e.nativeEvent.isComposing) return;
				e.preventDefault();
				onCancel();
			}}
		>
			<div className={textBar()}>
				<input
					ref={title}
					className={textField()}
					value={draft.title}
					maxLength={MAX_TITLE}
					placeholder={t("tasks.placeholder")}
					aria-label={t("tasks.placeholder")}
					onChange={(e) => onChange({ ...draft, title: e.target.value })}
				/>
				{onCancel && (
					<IconButton size="sm" title={t("tasks.cancel")} onMouseDown={keepFocus} onClick={onCancel}>
						<XIcon size={13} />
					</IconButton>
				)}
				<IconButton
					type="submit"
					size="sm"
					className="bg-white/10"
					title={t(onCancel ? "tasks.save" : "tasks.add")}
					disabled={!draft.title.trim()}
					onMouseDown={keepFocus}
				>
					{onCancel ? <CheckIcon size={13} /> : <PlusIcon size={14} />}
				</IconButton>
			</div>
			<div className="flex items-center gap-1">
				{choices.map(({ label, due }) => (
					<ChoiceChip key={due} on={draft.due === due} onClick={() => pickDue(draft.due === due ? "" : due)}>
						{label}
					</ChoiceChip>
				))}
				<DateTimeInput
					key={dateKey}
					type="date"
					value={draft.due}
					aria-label={t("tasks.date")}
					title={t("tasks.date")}
					aria-invalid={badDate}
					onChange={setDue}
				/>
				{(draft.due || badDate) && (
					<IconButton
						size="sm"
						tone="faint"
						title={t("tasks.clearDate")}
						onMouseDown={keepFocus}
						onClick={() => pickDue("")}
					>
						<XIcon size={11} />
					</IconButton>
				)}
				<PriorityButton value={draft.priority} onChange={(priority) => onChange({ ...draft, priority })} />
			</div>
			{(badDate || failed) && (
				<span role="alert" className="px-1 text-[11.5px] text-danger">
					{t(badDate ? "tasks.badDate" : "tasks.failed")}
				</span>
			)}
		</form>
	);
}
