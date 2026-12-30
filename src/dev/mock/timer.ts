import { type Countdown, IDLE, MINUTE, remaining, SECOND } from "../../modules/timer/countdown";
import { type ActionHandler, defineMock, provider } from "./kit";

const msOf = (payload: unknown) => Number((payload as { ms?: number } | null)?.ms);

/**
 * The backend's countdown (`countdown.rs`) for the browser: the actions the
 * timer and focus mocks share, really counting down. `patch` replaces the
 * countdown part of the provider's state.
 */
export function countdownActions(get: () => Countdown, patch: (next: Countdown) => void) {
	let timer: number | undefined;

	const set = (next: Countdown) => {
		window.clearTimeout(timer);
		patch(next);
		if (next.status === "running") timer = window.setTimeout(finish, remaining(next, Date.now()));
	};
	const finish = () => {
		const { status, totalMs } = get();
		if (status !== "running" && status !== "paused") return;
		set({ ...IDLE, status: "done", totalMs });
	};
	const start = (ms: number) => set({ status: "running", totalMs: ms, endsAt: Date.now() + ms, remainingMs: null });
	const stop = () => set({ ...IDLE, totalMs: get().totalMs });
	const pause = () => {
		const c = get();
		if (c.status === "running") set({ ...c, status: "paused", endsAt: null, remainingMs: remaining(c, Date.now()) });
	};
	const resume = () => {
		const c = get();
		if (c.status === "paused")
			set({ ...c, status: "running", endsAt: Date.now() + remaining(c, Date.now()), remainingMs: null });
	};
	const add = (ms: number) => {
		const c = get();
		if (c.status === "done") return start(ms);
		if (c.status === "idle") return;
		set({
			...c,
			totalMs: c.totalMs + ms,
			endsAt: c.endsAt === null ? null : c.endsAt + ms,
			remainingMs: c.remainingMs === null ? null : c.remainingMs + ms,
		});
	};

	return {
		start,
		finish,
		pause,
		resume,
		/** What the UI can ask of either provider. */
		actions: {
			pause,
			resume,
			add: (payload) => add(msOf(payload)),
			stop,
			dismiss: () => {
				if (get().status === "done") stop();
			},
			// The preview has no sound; answered so the log shows it went through.
			chime: () => {},
		} satisfies Record<string, ActionHandler>,
	};
}

/** `ms` of a "start" payload, or `fallback` without one. */
export const startMs = (payload: unknown, fallback: number) => msOf(payload) || fallback;

const state = provider<Countdown>("timer", IDLE);
const engine = countdownActions(state.get, state.set);

export const timerMock = defineMock({
	label: "Timer",
	start: () => state.publish(),
	controls: [
		{ kind: "button", label: "Start 5 min", run: () => engine.start(5 * MINUTE) },
		{ kind: "button", label: "Start 5 s", run: () => engine.start(5 * SECOND) },
		{ kind: "button", label: "Finish now", run: engine.finish },
	],
	actions: {
		timer: {
			...engine.actions,
			start: (payload) => engine.start(startMs(payload, MINUTE)),
			restart: () => engine.start(state.get().totalMs),
		},
	},
});
