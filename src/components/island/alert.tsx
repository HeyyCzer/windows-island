import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { cn } from "../../core/cn";
import { createAlertGuard } from "./alertGuard";

/**
 * Building blocks of a one-line alert (`ModuleView.alert`): the two lines of
 * text and its buttons, so every module's alert reads the same.
 */

const guard = createAlertGuard();

/** The row around module `id`'s alert; drops the click that was meant for the alert before it. */
export function AlertRow({ id, children }: { id: string; children: ReactNode }) {
	const onClickCapture = (e: MouseEvent) => {
		const now = Date.now();
		if (guard.ignores(id, now)) e.stopPropagation();
		else if ((e.target as Element).closest("button")) guard.answered(id, now);
	};
	return (
		<div className="flex h-full items-center gap-3 px-3" onClickCapture={onClickCapture}>
			{children}
		</div>
	);
}

/** A bold first line and a dim second one, both cut to one line. */
export function AlertText({
	title,
	subtitle,
	titleClassName,
}: {
	title: ReactNode;
	subtitle?: ReactNode;
	titleClassName?: string;
}) {
	return (
		<span className="flex min-w-0 flex-1 flex-col">
			<strong className={cn("truncate text-[14px]/[1.25] font-[650] text-text", titleClassName)}>{title}</strong>
			{subtitle != null && subtitle !== "" && (
				<span className="truncate text-[12px]/[1.3] text-text-dim">{subtitle}</span>
			)}
		</span>
	);
}

/** A rounded square holding the alert's icon. */
export function AlertIcon({ children, background }: { children: ReactNode; background: string }) {
	return (
		<span className="grid size-9 flex-none place-items-center rounded-xl text-white" style={{ background }}>
			{children}
		</span>
	);
}

/**
 * A button of an alert. `color` fills it (the main action); without it, it's
 * a quiet grey one. `danger` makes the text red.
 */
export function AlertButton({
	children,
	onClick,
	color,
	danger,
	disabled,
	title,
}: {
	children: ReactNode;
	onClick: () => void;
	color?: string;
	danger?: boolean;
	disabled?: boolean;
	title?: string;
}) {
	return (
		<button
			type="button"
			title={title}
			disabled={disabled}
			className={cn(
				"h-8 flex-none rounded-2xl px-3.25 text-[12px] font-bold transition-[filter,background] duration-150 enabled:hover:brightness-114 disabled:opacity-55",
				color ? "bg-(--alert-color) text-white" : "bg-white/10 text-text-dim",
				danger && "text-[#ff453a]",
			)}
			style={color ? ({ "--alert-color": color } as CSSProperties) : undefined}
			onClick={onClick}
		>
			{children}
		</button>
	);
}
