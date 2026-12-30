import { type Countdown, IDLE } from "../timer/countdown";

export const FOCUS_PROVIDER = "focus";

/** Mirrors the state of `src-tauri/src/providers/focus.rs`. */
export interface FocusState extends Countdown {
	phase: "focus" | "break";
	/** New Windows notifications are being held back right now. */
	holding: boolean;
	/** How many were held back in this session; kept until the next one starts. */
	held: number;
}

export const FOCUS_IDLE: FocusState = { ...IDLE, phase: "focus", holding: false, held: 0 };

export const FOCUS_SHORTCUT = "focus-toggle";

/** `color` for rings and text, `fill` for buttons and tiles with white text on them. */
export const PHASE_COLORS: Record<FocusState["phase"], { color: string; fill: string }> = {
	focus: { color: "#9B8CFF", fill: "#6a58d8" },
	break: { color: "#5FE3B0", fill: "#1d8f69" },
};
