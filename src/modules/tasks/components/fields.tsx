/** Small form controls that work inside the island window (shared with the reminders). */
import type { ComponentProps, KeyboardEvent, MouseEvent } from "react";
import { tv } from "tailwind-variants";

/** On a button beside a field: the click leaves the cursor in the field. */
export const keepFocus = (e: MouseEvent) => e.preventDefault();

/**
 * Before a click or Enter takes away the form's date and time fields: a cursor
 * in one of them goes to `field`, or the keyboard would leave the island.
 */
export function leaveDateFields(field: HTMLInputElement | null) {
	const active = document.activeElement;
	if (!(active instanceof HTMLInputElement) || active.form !== field?.form) return;
	if (active.type === "date" || active.type === "time") field?.focus();
}

const chip = tv({
	base: "h-6 flex-none rounded-full bg-white/7 px-2.5 text-[11.5px] font-semibold text-text-dim transition-colors duration-150 hover:bg-white/12 hover:text-text",
	variants: {
		/** The picked one: filled light, dark text, so it doesn't rely on a hue. */
		on: { true: "bg-white/85 text-black hover:bg-white/85 hover:text-black" },
	},
});

/** One of a few quick choices. */
export function ChoiceChip({ on, className, ...rest }: ComponentProps<"button"> & { on: boolean }) {
	return (
		<button
			type="button"
			aria-pressed={on}
			className={chip({ on, class: className })}
			onMouseDown={keepFocus}
			{...rest}
		/>
	);
}

const dateTime = tv({
	base: "h-6 flex-none rounded-full bg-white/7 px-2.5 text-[11.5px] font-semibold text-text tabular-nums outline-none [color-scheme:dark] select-text focus:bg-white/12 [&::-webkit-calendar-picker-indicator]:hidden",
	variants: { empty: { true: "text-text-faint focus:text-text" } },
});

/** Keys that open the browser's picker, which would pop up outside the island's clickable area. */
const opensPicker = (e: KeyboardEvent) =>
	e.key === "F4" || e.key === " " || (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp"));

/** A typed date (`YYYY-MM-DD`) or time (`HH:MM`), without the browser's picker. */
export function DateTimeInput({
	type,
	value,
	onChange,
	className,
	...rest
}: Omit<ComponentProps<"input">, "type" | "value" | "onChange"> & {
	type: "date" | "time";
	value: string;
	onChange: (value: string) => void;
}) {
	return (
		<input
			type={type}
			className={dateTime({ empty: !value, class: className })}
			value={value}
			// Four-digit years only: without a limit the field takes six.
			{...(type === "date" ? { min: "2000-01-01", max: "9999-12-31" } : {})}
			onChange={(e) => onChange(e.target.value)}
			onKeyDown={(e) => opensPicker(e) && e.preventDefault()}
			{...rest}
		/>
	);
}

/** The panel's main text field, as a rounded bar. */
export const textBar = tv({
	base: "flex h-8.5 flex-none items-center gap-1.5 rounded-[17px] bg-white/7 pr-1 pl-3",
});

export const textField = tv({
	base: "h-full min-w-0 flex-1 bg-transparent text-[13px] text-text outline-none select-text placeholder:text-text-faint",
});

/** Buttons of a row that show on hover, or while one of them has the keyboard. */
export const rowActions =
	"flex flex-none gap-0.5 opacity-0 transition-opacity duration-150 group-hover:opacity-100 has-focus-visible:opacity-100";
