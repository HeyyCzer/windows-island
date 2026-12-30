import { FlagIcon, SignalHighIcon, SignalLowIcon, SignalMediumIcon } from "lucide-react";
import { useT } from "../../../core/i18n";
import { PRIORITIES, type Priority } from "../tasks";
import { keepFocus } from "./fields";

/** More bars for a higher priority, so the color isn't the only cue. */
const LOOK = {
	low: { Icon: SignalLowIcon, color: "#7CC4FF" },
	medium: { Icon: SignalMediumIcon, color: "#FFD60A" },
	high: { Icon: SignalHighIcon, color: "#FF6B63" },
};

/** A task's priority in the list; nothing when it has none. */
export function PriorityMark({ priority }: { priority: Priority }) {
	const t = useT();
	if (priority === "none") return null;
	const { Icon, color } = LOOK[priority];
	const label = t("tasks.priority.is", { priority: t(`tasks.priority.${priority}`) });
	return (
		<span role="img" aria-label={label} title={label} className="flex-none">
			<Icon size={16} strokeWidth={3} color={color} />
		</span>
	);
}

/** Each click goes to the next priority, and from the highest back to none. */
export function PriorityButton({ value, onChange }: { value: Priority; onChange: (value: Priority) => void }) {
	const t = useT();
	const look = value === "none" ? { Icon: FlagIcon, color: undefined } : LOOK[value];
	const label = t("tasks.priority.is", { priority: t(`tasks.priority.${value}`) });
	return (
		<button
			type="button"
			aria-label={label}
			title={t("tasks.priority.change")}
			className="flex h-6 flex-none items-center gap-1 rounded-full bg-white/7 px-2.5 text-[11.5px] font-semibold text-text-dim transition-colors duration-150 hover:bg-white/12"
			style={{ color: look.color }}
			onMouseDown={keepFocus}
			onClick={() => onChange(PRIORITIES[(PRIORITIES.indexOf(value) + 1) % PRIORITIES.length])}
		>
			<look.Icon size={13} strokeWidth={2.5} />
			{value === "none" ? t("tasks.priority.label") : t(`tasks.priority.${value}`)}
		</button>
	);
}
