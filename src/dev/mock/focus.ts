import { getSettings, moduleEnabled, readSetting, subscribeSettings } from "../../core/settings";
import { breakMinutes, focusMinutes, holdNotifications } from "../../modules/focus/settings";
import { FOCUS_IDLE, type FocusState } from "../../modules/focus/types";
import { MINUTE, SECOND } from "../../modules/timer/countdown";
import { defineMock, provider } from "./kit";
import { countdownActions, startMs } from "./timer";

const enabled = moduleEnabled({ id: "focus", title: "focus.title" });
const setting = <T>(def: Parameters<typeof readSetting<T>>[1]) => readSetting(getSettings(), def);

const state = provider<FocusState>("focus", FOCUS_IDLE);

/** `holding` follows the state and the settings, as in the backend. */
const publish = (patch: Partial<FocusState>) =>
	state.set((prev) => {
		const next = { ...prev, ...patch };
		const holding =
			setting(enabled) && setting(holdNotifications) && next.phase === "focus" && next.status === "running";
		return { ...next, holding };
	});

const engine = countdownActions(state.get, publish);

const startFocus = (ms = setting(focusMinutes) * MINUTE) => {
	publish({ phase: "focus", held: 0 });
	engine.start(ms);
};
const startBreak = (ms = setting(breakMinutes) * MINUTE) => {
	publish({ phase: "break" });
	engine.start(ms);
};
const toggle = () => {
	const { status } = state.get();
	if (status === "running") engine.pause();
	else if (status === "paused") engine.resume();
	else startFocus();
};

export const focusMock = defineMock({
	label: "Focus",
	start: () => {
		publish({});
		// The hold setting or the module may be switched during a session.
		let before = getSettings();
		subscribeSettings(() => {
			if (getSettings() === before) return;
			before = getSettings();
			publish({});
		});
	},
	controls: [
		{ kind: "button", label: "Focus 10 s", run: () => startFocus(10 * SECOND) },
		{ kind: "button", label: "Break 10 s", run: () => startBreak(10 * SECOND) },
		{ kind: "button", label: "Finish now", run: engine.finish },
		{
			kind: "button",
			label: "Hold a notification",
			run: () => state.get().holding && publish({ held: state.get().held + 1 }),
		},
		{ kind: "button", label: "Toggle shortcut", run: toggle },
	],
	actions: {
		focus: {
			...engine.actions,
			start: (payload) => startFocus(startMs(payload, setting(focusMinutes) * MINUTE)),
			startBreak: (payload) => startBreak(startMs(payload, setting(breakMinutes) * MINUTE)),
			toggle,
		},
	},
});
