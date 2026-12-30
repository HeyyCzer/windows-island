import { CheckIcon, PencilIcon, XIcon } from "lucide-react";
import { type CSSProperties, Fragment, type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { IconButton, TextButton } from "../../../components/ui/button";
import { Empty, SectionLabel } from "../../../components/ui/text";
import { providerAction } from "../../../core/bridge";
import { cn } from "../../../core/cn";
import { useLocale, useT } from "../../../core/i18n";
import { createStore } from "../../../core/island";
import { type IslandTyping, useIslandTyping } from "../../../core/useIslandTyping";
import { useNow } from "../../ai-agents/common/format";
import {
	type DueKind,
	daysBetween,
	dueKind,
	fromDay,
	sortTasks,
	TASKS_LIME,
	TASKS_PROVIDER,
	type Task,
	type TasksState,
	toDay,
} from "../tasks";
import { rowActions } from "./fields";
import { PriorityMark } from "./Priority";
import { type TaskDraft, TaskForm } from "./TaskForm";

const EMPTY: TaskDraft = { title: "", due: "", priority: "none" };

/** Outlives the panel: an alert or another tab may take its place while a task is being typed. */
const newTask = createStore(EMPTY);
/** The task being edited, with what was changed so far; outlives the panel too. */
const editedTask = createStore<{ id: string; draft: TaskDraft } | null>(null);
/** Ends the edit of `id`, unless another one took its place. */
const closeEdit = (id: string) => editedTask.set((now) => (now?.id === id ? null : now));

/** Sends an action; false when the backend refused it. */
type Run = (action: string, payload?: unknown) => Promise<boolean>;

/** Quick add, and the list: open tasks by date and priority, then the finished ones. */
export function TasksPanel({ state }: { state: TasksState | undefined }) {
	const t = useT();
	const typing = useIslandTyping("tasks");
	const today = toDay(new Date(useNow(30_000)));
	const draft = newTask.use();
	const edited = editedTask.use();
	/** Only a click on the pencil takes the keyboard, not an edit that shows up again with the panel. */
	const takesFocus = useRef(false);
	const [failed, setFailed] = useState(false);
	const items = useMemo(() => sortTasks(state?.items ?? []), [state]);
	const firstDone = items.find((task) => task.done)?.id;

	const gone = !!edited && !!state && !state.items.some((task) => task.id === edited.id);
	useEffect(() => {
		if (gone) editedTask.set(null);
	}, [gone]);

	const edit = ({ id, title, due, priority }: Task) => {
		takesFocus.current = true;
		editedTask.set({ id, draft: { title, due: due ?? "", priority } });
	};

	const run: Run = async (action, payload) => {
		try {
			await providerAction(TASKS_PROVIDER, action, payload);
			setFailed(false);
			return true;
		} catch {
			setFailed(true);
			return false;
		}
	};

	const add = async () => {
		// Emptied right away, so a second Enter can't add it twice; put back if it wasn't saved.
		newTask.set(EMPTY);
		const added = await run("add", { title: draft.title.trim(), due: draft.due || null, priority: draft.priority });
		if (!added) newTask.set((now) => (now.title ? now : draft));
	};

	return (
		<div className="flex h-full flex-col gap-2" onClick={(e) => e.stopPropagation()} {...typing.props}>
			<TaskForm draft={draft} onChange={newTask.set} onSubmit={add} today={today} failed={failed} />
			{items.length === 0 ? (
				<Empty>{t("tasks.empty")}</Empty>
			) : (
				<ul
					className="min-h-0 flex-1 list-none overflow-y-auto pr-1 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/14"
					data-scroll
				>
					{items.map((task) => (
						<Fragment key={task.id}>
							{task.id === firstDone && (
								<li className="flex h-7 items-center justify-between pl-2">
									<SectionLabel size="sm">{t("tasks.completed")}</SectionLabel>
									<TextButton onClick={() => run("clearDone")}>{t("tasks.clearDone")}</TextButton>
								</li>
							)}
							{task.id === edited?.id ? (
								<EditRow
									id={task.id}
									draft={edited.draft}
									today={today}
									take={typing.take}
									takesFocus={takesFocus}
									run={run}
								/>
							) : (
								<Row task={task} today={today} run={run} onEdit={() => edit(task)} />
							)}
						</Fragment>
					))}
				</ul>
			)}
		</div>
	);
}

function Row({ task, today, run, onEdit }: { task: Task; today: string; run: Run; onEdit: () => void }) {
	const t = useT();
	return (
		<li className="group flex h-8.5 items-center gap-2.5 rounded-[10px] px-2 hover:bg-white/6">
			<label className="relative grid size-4.5 flex-none place-items-center">
				<input
					type="checkbox"
					className="peer absolute inset-0 appearance-none rounded-md border-[1.5px] border-white/35 transition-colors duration-150 checked:border-transparent checked:bg-(--tasks-color) hover:not-checked:border-white/70"
					style={{ "--tasks-color": TASKS_LIME } as CSSProperties}
					checked={task.done}
					aria-label={task.title}
					onChange={() => run("toggle", { id: task.id })}
				/>
				<CheckIcon
					size={12}
					strokeWidth={3.5}
					className="pointer-events-none relative text-black opacity-0 peer-checked:opacity-100"
				/>
			</label>
			<span
				className={cn("min-w-0 flex-1 truncate text-[13px] font-[550]", task.done && "text-text-faint line-through")}
				title={task.title}
			>
				{task.title}
			</span>
			<span className={rowActions}>
				<IconButton size="sm" title={t("tasks.edit")} onClick={onEdit}>
					<PencilIcon size={12} />
				</IconButton>
				<IconButton size="sm" tone="danger" title={t("tasks.remove")} onClick={() => run("remove", { id: task.id })}>
					<XIcon size={13} />
				</IconButton>
			</span>
			{!task.done && <PriorityMark priority={task.priority} />}
			{task.due && <DueLabel due={task.due} today={today} done={task.done} />}
		</li>
	);
}

const DUE_STYLE: Record<DueKind, string> = {
	overdue: "bg-[rgba(255,95,87,0.15)] text-danger",
	today: "bg-[rgba(166,216,84,0.18)] text-[#c4ec83]",
	tomorrow: "text-text-dim",
	later: "text-text-dim",
};

function DueLabel({ due, today, done }: { due: string; today: string; done: boolean }) {
	const t = useT();
	const locale = useLocale();
	const kind = dueKind(due, today);
	const day = fromDay(due);
	if (!day) return null;

	const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, options).format(day);
	const near = Math.abs(daysBetween(today, due)) < 7;
	const date = near
		? format({ weekday: "short", day: "numeric" })
		: format({ day: "numeric", month: "short", year: due.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric" });
	const text =
		kind === "today"
			? t("tasks.today")
			: kind === "tomorrow"
				? t("tasks.tomorrow")
				: kind === "overdue" && !done
					? t("tasks.overdue", { date })
					: date;
	return (
		<span
			className={cn(
				"flex-none rounded-full px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap tabular-nums",
				done ? "text-text-faint" : DUE_STYLE[kind],
			)}
			title={format({ dateStyle: "full" })}
		>
			{text}
		</span>
	);
}

/** The row turned into a form. Enter saves, Escape goes back. */
function EditRow({
	id,
	draft,
	today,
	take,
	takesFocus,
	run,
}: {
	id: string;
	draft: TaskDraft;
	today: string;
	take: IslandTyping["take"];
	takesFocus: RefObject<boolean>;
	run: Run;
}) {
	const input = useRef<HTMLInputElement>(null);
	const row = useRef<HTMLLIElement>(null);

	useEffect(() => {
		if (takesFocus.current) take(input.current);
		takesFocus.current = false;
		row.current?.scrollIntoView({ block: "nearest" });
	}, [take, takesFocus]);

	const save = async () => {
		const saved = await run("update", {
			id,
			title: draft.title.trim(),
			due: draft.due || null,
			priority: draft.priority,
		});
		if (saved) closeEdit(id);
	};

	return (
		<li ref={row} className="my-1 rounded-2xl bg-white/5 p-1.5">
			<TaskForm
				draft={draft}
				onChange={(next) => editedTask.set({ id, draft: next })}
				onSubmit={save}
				onCancel={() => closeEdit(id)}
				today={today}
				inputRef={input}
			/>
		</li>
	);
}
