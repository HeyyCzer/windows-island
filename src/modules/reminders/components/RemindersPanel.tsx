import { CheckIcon, PencilIcon, PlusIcon, XIcon } from "lucide-react";
import { type FormEvent, type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react";
import { IconButton } from "../../../components/ui/button";
import { Empty } from "../../../components/ui/text";
import { providerAction } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { useT } from "../../../core/i18n";
import { createStore } from "../../../core/island";
import { type IslandTyping, useIslandTyping } from "../../../core/useIslandTyping";
import {
	ChoiceChip,
	DateTimeInput,
	keepFocus,
	leaveDateFields,
	rowActions,
	textBar,
	textField,
} from "../../tasks/components/fields";
import { toDay } from "../../tasks/tasks";
import {
	customTime,
	MAX_TEXT,
	nextHour,
	quickTime,
	REMINDERS_PINK_FILL,
	REMINDERS_PROVIDER,
	type Reminder,
	type RemindersState,
	toTime,
	type When,
} from "../reminders";
import { WhenText } from "./WhenText";

interface Draft {
	text: string;
	when: When;
	/** For `when: "custom"`, as the fields hold them. */
	day: string;
	time: string;
}

const EMPTY: Draft = { text: "", when: "in10", day: "", time: "" };

/** Outlives the panel: an alert or another tab may take its place while a reminder is being typed. */
const newReminder = createStore(EMPTY);

interface Edit {
	id: string;
	text: string;
	day: string;
	time: string;
	/** The date and time it started from. */
	original: { day: string; time: string };
}

/** The reminder being edited, with what was changed so far; outlives the panel too. */
const editedReminder = createStore<Edit | null>(null);
/** Ends the edit of `id`, unless another one took its place. */
const closeEdit = (id: string) => editedReminder.set((now) => (now?.id === id ? null : now));

/** Why a reminder wasn't saved. */
type Problem = "past" | "badTime" | "failed";

/** Sends an action; false when the backend refused it. */
type Run = (action: string, payload: unknown) => Promise<boolean>;

const button =
	"h-6.5 flex-none rounded-full px-2.75 text-[11.5px] font-bold transition-[filter] duration-150 hover:brightness-114";

/** New reminder with its time, and the list: the due ones first, then what's coming. */
export function RemindersPanel({ state, snooze }: { state: RemindersState | undefined; snooze: number }) {
	const t = useT();
	const typing = useIslandTyping("reminders");
	const edited = editedReminder.use();
	/** Only a click on the pencil takes the keyboard, not an edit that shows up again with the panel. */
	const takesFocus = useRef(false);
	const [problem, setProblem] = useState<Problem | null>(null);
	const items = state?.items ?? [];

	const gone = !!edited && !!state && !state.items.some((r) => r.id === edited.id);
	useEffect(() => {
		if (gone) editedReminder.set(null);
	}, [gone]);

	const edit = ({ id, text, at }: Reminder) => {
		const date = new Date(at);
		const original = { day: toDay(date), time: toTime(date) };
		takesFocus.current = true;
		editedReminder.set({ id, text, ...original, original });
	};

	const run: Run = async (action, payload) => {
		try {
			await providerAction(REMINDERS_PROVIDER, action, payload);
			setProblem(null);
			return true;
		} catch {
			setProblem("failed");
			return false;
		}
	};

	return (
		<div className="flex h-full flex-col gap-2" onClick={(e) => e.stopPropagation()} {...typing.props}>
			<AddForm run={run} problem={problem} setProblem={setProblem} />
			{items.length === 0 ? (
				<Empty>{t("reminders.empty")}</Empty>
			) : (
				<ul
					className="min-h-0 flex-1 list-none overflow-y-auto pr-1 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/14"
					data-scroll
				>
					{items.map((reminder) =>
						reminder.id === edited?.id ? (
							<EditRow key={reminder.id} edit={edited} take={typing.take} takesFocus={takesFocus} run={run} />
						) : (
							<Row key={reminder.id} reminder={reminder} snooze={snooze} run={run} onEdit={() => edit(reminder)} />
						),
					)}
				</ul>
			)}
		</div>
	);
}

function ProblemText({ problem }: { problem: Problem }) {
	const t = useT();
	return (
		<span role="alert" className="px-1 text-[11.5px] text-danger">
			{t(`reminders.${problem}`)}
		</span>
	);
}

function AddForm({
	run,
	problem,
	setProblem,
}: {
	run: Run;
	problem: Problem | null;
	setProblem: (problem: Problem | null) => void;
}) {
	const t = useT();
	const draft = newReminder.use();
	const input = useRef<HTMLInputElement>(null);

	const change = (next: Partial<Draft>) => {
		setProblem(null);
		newReminder.set((prev) => ({ ...prev, ...next }));
	};
	const pick = (when: When) => {
		if (when !== "custom") leaveDateFields(input.current);
		const now = Date.now();
		// Fields left from before may be in the past by now.
		const stale = (customTime(draft.day, draft.time) ?? 0) <= now;
		change({ when, ...(when === "custom" && stale ? nextHour(now) : {}) });
	};
	const submit = async (e: FormEvent) => {
		e.preventDefault();
		const text = draft.text.trim();
		if (!text) return;
		const now = Date.now();
		const at = draft.when === "custom" ? customTime(draft.day, draft.time) : quickTime(draft.when, now);
		if (at === null) return setProblem("badTime");
		if (at <= now) return setProblem("past");
		leaveDateFields(input.current);
		// Emptied right away, so a second Enter can't add it twice; put back if it wasn't saved.
		newReminder.set(EMPTY);
		if (!(await run("add", { text, at }))) newReminder.set((latest) => (latest.text ? latest : draft));
	};

	const choices: { when: When; label: string }[] = [
		{ when: "in10", label: t("reminders.when.in10") },
		{ when: "in30", label: t("reminders.when.in30") },
		{ when: "in60", label: t("reminders.when.in60") },
		{ when: "tomorrow", label: t("reminders.when.tomorrow") },
		{ when: "custom", label: t("reminders.when.custom") },
	];

	return (
		<form className="flex flex-none flex-col gap-1.5" noValidate data-no-drag onSubmit={submit}>
			<div className={textBar()}>
				<input
					ref={input}
					className={textField()}
					value={draft.text}
					maxLength={MAX_TEXT}
					placeholder={t("reminders.placeholder")}
					aria-label={t("reminders.placeholder")}
					onChange={(e) => change({ text: e.target.value })}
				/>
				<IconButton
					type="submit"
					size="sm"
					className="bg-white/10"
					title={t("reminders.add")}
					disabled={!draft.text.trim()}
					onMouseDown={keepFocus}
				>
					<PlusIcon size={14} />
				</IconButton>
			</div>
			<div className="flex items-center gap-1">
				{choices.map(({ when, label }) => (
					<ChoiceChip key={when} on={draft.when === when} onClick={() => pick(when)}>
						{label}
					</ChoiceChip>
				))}
			</div>
			{draft.when === "custom" && (
				<div className="flex items-center gap-1">
					<WhenFields day={draft.day} time={draft.time} onChange={change} />
				</div>
			)}
			{problem && <ProblemText problem={problem} />}
		</form>
	);
}

function WhenFields({
	day,
	time,
	onChange,
}: {
	day: string;
	time: string;
	onChange: (next: { day?: string; time?: string }) => void;
}) {
	const t = useT();
	return (
		<>
			<DateTimeInput type="date" value={day} aria-label={t("reminders.date")} onChange={(v) => onChange({ day: v })} />
			<DateTimeInput
				type="time"
				value={time}
				aria-label={t("reminders.time")}
				onChange={(v) => onChange({ time: v })}
			/>
		</>
	);
}

function Row({ reminder, snooze, run, onEdit }: { reminder: Reminder; snooze: number; run: Run; onEdit: () => void }) {
	const t = useT();
	const { id, due } = reminder;
	return (
		<li
			className={cn(
				"group flex h-8.5 items-center gap-2 rounded-[10px] px-2 hover:bg-white/6",
				due && "bg-[rgba(255,126,182,0.12)] hover:bg-[rgba(255,126,182,0.16)]",
			)}
		>
			<span className="min-w-0 flex-1 truncate text-[13px] font-[550]" title={reminder.text}>
				{reminder.text}
			</span>
			<span className={rowActions}>
				<IconButton size="sm" title={t("reminders.edit")} onClick={onEdit}>
					<PencilIcon size={12} />
				</IconButton>
				<IconButton size="sm" tone="danger" title={t("reminders.remove")} onClick={() => run("remove", { id })}>
					<XIcon size={13} />
				</IconButton>
			</span>
			<span className={cn("flex-none text-[11.5px] font-semibold text-text-dim tabular-nums", due && "text-[#ffa9cd]")}>
				<WhenText at={reminder.at} />
			</span>
			{due && (
				<>
					<button
						type="button"
						className={cn(button, "bg-white/10 text-text-dim")}
						title={t("reminders.snooze.for", { n: snooze })}
						onClick={() => run("snooze", { id, minutes: snooze })}
					>
						{t("reminders.snooze.action")}
					</button>
					<button
						type="button"
						className={cn(button, "text-white")}
						style={{ background: REMINDERS_PINK_FILL }}
						onClick={() => run("done", { id })}
					>
						{t("reminders.done")}
					</button>
				</>
			)}
		</li>
	);
}

/** The row turned into a form. Enter saves, Escape goes back. */
function EditRow({
	edit,
	take,
	takesFocus,
	run,
}: {
	edit: Edit;
	take: IslandTyping["take"];
	takesFocus: RefObject<boolean>;
	run: Run;
}) {
	const t = useT();
	const { id, text, day, time, original } = edit;
	const change = (next: Partial<Edit>) => {
		setProblem(null);
		editedReminder.set({ ...edit, ...next });
	};
	const [problem, setProblem] = useState<Problem | null>(null);
	const input = useRef<HTMLInputElement>(null);
	const row = useRef<HTMLLIElement>(null);

	useEffect(() => {
		if (takesFocus.current) take(input.current);
		takesFocus.current = false;
		row.current?.scrollIntoView({ block: "nearest" });
	}, [take, takesFocus]);

	const save = async (e: FormEvent) => {
		e.preventDefault();
		if (!text.trim()) return;
		// The time is only sent when it changed: fixing a typo keeps the seconds, and a due reminder due.
		const moved = day !== original.day || time !== original.time;
		const at = customTime(day, time);
		if (moved && at === null) return setProblem("badTime");
		if (moved && at !== null && at <= Date.now()) return setProblem("past");
		const saved = await run("update", { id, text: text.trim(), ...(moved ? { at } : {}) });
		if (saved) closeEdit(id);
	};
	const onKeyDown = (e: KeyboardEvent) => {
		if (e.key !== "Escape" || e.nativeEvent.isComposing) return;
		e.preventDefault();
		closeEdit(id);
	};

	return (
		<li ref={row} className="my-1 rounded-2xl bg-white/5 p-1.5">
			<form className="flex flex-col gap-1.5" noValidate data-no-drag onSubmit={save} onKeyDown={onKeyDown}>
				<div className={textBar()}>
					<input
						ref={input}
						className={textField()}
						value={text}
						maxLength={MAX_TEXT}
						aria-label={t("reminders.placeholder")}
						onChange={(e) => change({ text: e.target.value })}
					/>
					<IconButton size="sm" title={t("reminders.cancel")} onMouseDown={keepFocus} onClick={() => closeEdit(id)}>
						<XIcon size={13} />
					</IconButton>
					<IconButton
						type="submit"
						size="sm"
						className="bg-white/10"
						title={t("reminders.save")}
						disabled={!text.trim()}
						onMouseDown={keepFocus}
					>
						<CheckIcon size={13} />
					</IconButton>
				</div>
				<div className="flex items-center gap-1">
					<WhenFields day={day} time={time} onChange={change} />
				</div>
				{problem && <ProblemText problem={problem} />}
			</form>
		</li>
	);
}
