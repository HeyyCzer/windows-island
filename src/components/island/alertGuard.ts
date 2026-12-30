/** Longest gap between the two clicks of a double click (ms). */
export const DOUBLE_CLICK_MS = 400;

/**
 * Answering an alert may bring up another module's in the same place, with its
 * buttons under the pointer: the second half of a double click must not answer
 * that one unseen. `ignores` is asked at each click on an alert.
 */
export function createAlertGuard() {
	let last = { id: "", at: Number.NEGATIVE_INFINITY };
	return {
		/** Whether a click on `id`'s alert at `now` belongs to the answer to another one. */
		ignores: (id: string, now: number) => id !== last.id && now - last.at < DOUBLE_CLICK_MS,
		/** `id`'s alert was answered. */
		answered: (id: string, now: number) => {
			last = { id, at: now };
		},
	};
}
