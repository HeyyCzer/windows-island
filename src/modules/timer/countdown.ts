/**
 * The countdown shared by the Timer and Focus modules. It runs in the backend
 * (`src-tauri/src/providers/countdown.rs`), which publishes only when something
 * changes; the seconds in between are worked out here from `endsAt`.
 */

/** Mirrors `Countdown` in `countdown.rs`. Times are Unix ms. */
export interface Countdown {
	status: "idle" | "running" | "paused" | "done";
	totalMs: number;
	/** Only while running. */
	endsAt: number | null;
	/** Only while paused. */
	remainingMs: number | null;
}

export const IDLE: Countdown = { status: "idle", totalMs: 0, endsAt: null, remainingMs: null };

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** What the backend accepts. */
export const MIN_MS = SECOND;
export const MAX_MS = 24 * HOUR;

/** Time left (ms); zero when nothing is counting. */
export function remaining(c: Countdown, now: number): number {
	if (c.status === "running" && c.endsAt !== null) return Math.max(0, c.endsAt - now);
	if (c.status === "paused") return Math.max(0, c.remainingMs ?? 0);
	return 0;
}

/** The share of the time still left, from 1 (just started) to 0. */
export function progress(c: Countdown, now: number): number {
	return c.totalMs > 0 ? Math.min(1, remaining(c, now) / c.totalMs) : 0;
}

/** 90_000 → "1:30", 3_600_000 → "1:00:00". Rounds up, so "0:00" only shows at the very end. */
export function clockLabel(ms: number): string {
	const seconds = Math.max(0, Math.ceil(ms / SECOND));
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	const s = String(seconds % 60).padStart(2, "0");
	return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** Ms until `clockLabel` reads one second less, landing just past the change. */
export function untilNextSecond(left: number): number {
	return (left % SECOND || SECOND) + 5;
}

/** A length in words, in the user's language: "25 min", "1 hr 30 min". */
export function durationLabel(ms: number, locale: string): string {
	const seconds = Math.round(ms / SECOND);
	const parts: [number, "hour" | "minute" | "second"][] = [
		[Math.floor(seconds / 3600), "hour"],
		[Math.floor((seconds % 3600) / 60), "minute"],
		[seconds % 60, "second"],
	];
	const shown = parts.filter(([n]) => n > 0);
	return (shown.length ? shown : parts.slice(2))
		.map(([n, unit]) => new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "short" }).format(n))
		.join(" ");
}

/** Typed minutes ("25", "1.5", "1,5") as ms, or `null` when they aren't a length a countdown can have. */
export function parseMinutes(text: string): number | null {
	const clean = text.trim().replace(",", ".");
	if (!/^(\d+\.?\d*|\.\d+)$/.test(clean)) return null;
	const ms = Math.round(Number(clean) * 60) * SECOND;
	return ms >= MIN_MS && ms <= MAX_MS ? ms : null;
}
