/**
 * Typing inside the island. Its window never takes the keyboard by itself, so
 * a panel with inputs asks for it, holds the island open meanwhile, and gives
 * both back once the user is done.
 */
import {
	type FocusEvent,
	type KeyboardEvent,
	type MouseEvent,
	type RefObject,
	useEffect,
	useMemo,
	useRef,
} from "react";
import { command } from "./bridge";
import { useIsland } from "./island";

/** The window needs a moment to become the active one before an input can take the focus. */
const FOCUS_DELAY_MS = 30;
/** Still without the keyboard after this long: Windows refused it, so stop holding the island open. */
const REFUSED_MS = 800;
/** Lets the click that ended the typing go through before another window comes to the front. */
const GIVE_BACK_MS = 250;

/** Takes the keyboard: a text field, a date or a time. */
const isField = (el: unknown): el is HTMLElement =>
	el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type !== "checkbox");

export interface IslandTyping {
	/** Spread on the element around every input of the panel (one hook per panel). */
	props: {
		ref: RefObject<HTMLDivElement | null>;
		onMouseDown: (e: MouseEvent) => void;
		onFocus: (e: FocusEvent) => void;
		onBlur: (e: FocusEvent) => void;
		onKeyDown: (e: KeyboardEvent) => void;
	};
	/** Puts the cursor in `field`, e.g. right after it appeared. */
	take: (field: HTMLElement | null) => void;
}

/**
 * `reason` names this panel's hold on the island (see `IslandApi.keepOpen`).
 * Clicking a field takes the keyboard; Escape gives it back and closes the
 * island, unless the field handled the key (`preventDefault`).
 */
export function useIslandTyping(reason: string): IslandTyping {
	const island = useIsland();
	const latest = useRef(island);
	latest.current = island;
	const root = useRef<HTMLDivElement>(null);

	const typing = useMemo(() => {
		let held = false;
		/** The window took the keyboard for us and has to return it. */
		let owes = false;
		let focusing: number | undefined;
		let givingBack: number | undefined;

		const inside = () => !!root.current?.contains(document.activeElement);

		const hold = () => {
			window.clearTimeout(givingBack);
			held = true;
			owes = true;
			latest.current.keepOpen(true, reason);
		};
		const giveBack = () => {
			window.clearTimeout(givingBack);
			if (!owes) return;
			owes = false;
			// The user already went to another window, or on to another module's field: leave them there.
			if (document.hasFocus() && !isField(document.activeElement)) command("restore_focus");
		};
		const release = () => {
			window.clearTimeout(focusing);
			focusing = undefined;
			if (!held) return;
			held = false;
			latest.current.keepOpen(false, reason);
			window.clearTimeout(givingBack);
			givingBack = window.setTimeout(giveBack, GIVE_BACK_MS);
		};
		const take = (field: HTMLElement | null) => {
			if (!field) return;
			hold();
			command("focus_island");
			window.clearTimeout(focusing);
			focusing = window.setTimeout(() => {
				if (document.activeElement !== field) field.focus();
				focusing = window.setTimeout(() => {
					focusing = undefined;
					if (!document.hasFocus() || !inside()) release();
				}, REFUSED_MS);
			}, FOCUS_DELAY_MS);
		};

		return {
			take,
			/** A focused field that React removes fires no blur event: noticed after the render instead. */
			afterRender: () => {
				if (held && focusing === undefined && !inside()) release();
			},
			unmount: () => {
				release();
				giveBack();
			},
			props: {
				ref: root,
				onMouseDown: (e: MouseEvent) => {
					if (isField(e.target)) take(e.target);
				},
				onFocus: (e: FocusEvent) => {
					// Tabbing on to a button is still typing; clicking one ends it.
					if (isField(e.target) || (held && e.target.matches(":focus-visible"))) hold();
					else release();
				},
				onBlur: (e: FocusEvent) => {
					// Moving within the panel is up to `onFocus`.
					if (!e.currentTarget.contains(e.relatedTarget)) release();
				},
				onKeyDown: (e: KeyboardEvent) => {
					if (e.key !== "Escape" || e.defaultPrevented || e.nativeEvent.isComposing) return;
					e.preventDefault();
					if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
					release();
					giveBack();
					latest.current.collapse();
				},
			},
		};
	}, [reason]);

	useEffect(typing.afterRender);
	useEffect(() => typing.unmount, [typing]);

	return typing;
}
