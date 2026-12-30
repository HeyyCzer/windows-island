import { useEffect, useReducer } from "react";
import { type Countdown, remaining, untilNextSecond } from "./countdown";

/**
 * Time left (ms), re-rendering once a second while it runs. Each tick is lined
 * up with the countdown's own seconds: a plain interval started with it would
 * fire right on the change, and now and then skip or repeat a number. Only for
 * small leaf components.
 */
export function useRemaining(countdown: Countdown): number {
	const [, tick] = useReducer((n: number) => n + 1, 0);
	const endsAt = countdown.status === "running" ? countdown.endsAt : null;
	useEffect(() => {
		if (endsAt === null) return;
		let timer: number | undefined;
		const schedule = () => {
			const left = endsAt - Date.now();
			if (left > 0) timer = window.setTimeout(next, untilNextSecond(left));
		};
		const next = () => {
			tick();
			schedule();
		};
		schedule();
		return () => window.clearTimeout(timer);
	}, [endsAt]);
	return remaining(countdown, Date.now());
}
