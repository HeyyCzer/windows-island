/**
 * Whether the user is typing in the island, in any module's field. An alert
 * that took the panel's place then would send the rest of the sentence to the
 * app behind, so it waits (see `mayTakeOver`).
 */
import { useEffect, useState } from "react";

/** A cursor left in a field without a key for this long isn't typing: an alert can't wait forever. */
const IDLE_MS = 10_000;
/** After leaving a field: covers a click on a button of the same form, and the island closing. */
const LEAVE_MS = 400;

const NOT_TEXT = new Set(["checkbox", "range"]);

/** Takes the keyboard: a text field, a date or a time. */
export const isField = (el: unknown): el is HTMLElement =>
	el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !NOT_TEXT.has(el.type));

/** Whether an alert of `moduleId` may show now: while typing (`typingIn`: that panel's module), only its own. */
export function mayTakeOver(moduleId: string, typingIn: string | null): boolean {
	return typingIn === null || moduleId === typingIn;
}

export function useTyping(): boolean {
	const [typing, setTyping] = useState(false);
	useEffect(() => {
		let timer: number | undefined;
		const stopIn = (ms: number) => {
			window.clearTimeout(timer);
			timer = window.setTimeout(() => setTyping(false), ms);
		};
		const onActivity = (e: Event) => {
			if (!isField(e.target)) return;
			setTyping(true);
			stopIn(IDLE_MS);
		};
		const onLeave = () => stopIn(LEAVE_MS);
		document.addEventListener("focusin", onActivity);
		document.addEventListener("keydown", onActivity, true);
		document.addEventListener("input", onActivity, true);
		document.addEventListener("focusout", onLeave);
		return () => {
			window.clearTimeout(timer);
			document.removeEventListener("focusin", onActivity);
			document.removeEventListener("keydown", onActivity, true);
			document.removeEventListener("input", onActivity, true);
			document.removeEventListener("focusout", onLeave);
		};
	}, []);
	return typing;
}
