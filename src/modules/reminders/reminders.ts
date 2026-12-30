/** Shapes and times of the reminders. Mirrors `src-tauri/src/providers/reminders.rs`. */
import { daysBetween, fromDay, toDay } from "../tasks/tasks";

export const REMINDERS_PROVIDER = "reminders";
export const REMINDERS_PINK = "#FF7EB6";
/** `REMINDERS_PINK`, dark enough for white text on it. */
export const REMINDERS_PINK_FILL = "#D6488A";
/** Longest text the backend takes. */
export const MAX_TEXT = 200;

const MINUTE = 60_000;

export interface Reminder {
	id: string;
	text: string;
	/** Unix ms. */
	at: number;
	/** Its time came; stays so until answered. */
	due: boolean;
	createdAt: number;
}

export interface RemindersState {
	/** Sorted by `at`. */
	items: Reminder[];
}

/** The quick choices, plus a date and time of the user's own. */
export type When = "in10" | "in30" | "in60" | "tomorrow" | "custom";

const IN_MINUTES = { in10: 10, in30: 30, in60: 60 };
/** Hour of "tomorrow". */
const MORNING = 9;

/** When a quick choice made at `now` goes off. */
export function quickTime(when: Exclude<When, "custom">, now: number): number {
	if (when !== "tomorrow") return now + IN_MINUTES[when] * MINUTE;
	const d = new Date(now);
	return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, MORNING).getTime();
}

/** `HH:MM` of a local time, as `<input type="time">` wants it. */
export function toTime(date: Date): string {
	return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** A typed local date (`YYYY-MM-DD`) and time (`HH:MM`) in Unix ms; null when either isn't complete. */
export function customTime(day: string, time: string): number | null {
	const date = fromDay(day);
	const [, h, m] = time.match(/^([01]\d|2[0-3]):([0-5]\d)/) ?? [];
	if (!date || !h) return null;
	date.setHours(Number(h), Number(m));
	return date.getTime();
}

/** What the date and time fields start from: the next full hour. */
export function nextHour(now: number): { day: string; time: string } {
	const d = new Date(now);
	const next = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1);
	return { day: toDay(next), time: toTime(next) };
}

/** Days from today to a reminder's day: 0 today, 1 tomorrow, -1 yesterday. */
export const dayOffset = (at: number, now: number) => daysBetween(toDay(new Date(now)), toDay(new Date(at)));

/** "14:30" today, "tomorrow 14:30" next to today, "26 Dec, 14:30" otherwise. */
export function whenLabel(at: number, now: number, locale: string): string {
	const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" }).format(at);
	const offset = dayOffset(at, now);
	if (offset === 0) return time;
	if (Math.abs(offset) === 1) {
		return `${new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(offset, "day")} ${time}`;
	}
	const sameYear = new Date(at).getFullYear() === new Date(now).getFullYear();
	return new Intl.DateTimeFormat(locale, {
		day: "numeric",
		month: "short",
		year: sameYear ? undefined : "numeric",
		hour: "2-digit",
		minute: "2-digit",
	}).format(at);
}

/** "in 10 min", "2 hr ago"; null further away than a day, where the date says it better. */
export function untilLabel(at: number, now: number, locale: string): string | null {
	const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
	const minutes = Math.round((at - now) / MINUTE);
	if (Math.abs(minutes) < 60) return format.format(minutes, "minute");
	// Half hours, so an hour and a half doesn't read as two.
	const hours = Math.round(minutes / 30) / 2;
	return Math.abs(hours) < 24 ? format.format(hours, "hour") : null;
}
