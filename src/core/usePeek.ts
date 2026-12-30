import { useCallback, useEffect, useRef, useState } from "react";
import type { ModuleEntry, ModuleView } from "./types";

const PEEK_DURATION = 3800;
/** After the pointer leaves a held peek, it stays this long before closing. */
const PEEK_LINGER = 1500;

/**
 * Whether new activity has to wait: it's `quiet`, or an alert the user asked
 * for is up (`answering`) and the peek would run out unseen behind it.
 */
export function peekWaits(view: Pick<ModuleView, "requested">, quiet: boolean, answering: boolean): boolean {
	return (quiet || answering) && !view.requested;
}

/**
 * Briefly shows a module when it reports new activity (its `activityKey`
 * changes), or on demand with `peek`. While the pointer is over the island
 * (`hold`), the peek doesn't run out, so its buttons can be reached.
 * Activity that has to wait (see `peekWaits`) doesn't peek: the last module
 * that would have does afterwards, if it still has something to show.
 */
export function usePeek(entries: ModuleEntry[], quiet = false) {
	const [peekId, setPeekId] = useState<string | null>(null);
	/** The peek shows the full panel even if the module has an alert. */
	const [full, setFull] = useState(false);
	const timer = useRef<number | undefined>(undefined);
	const held = useRef(false);
	const current = useRef<string | null>(null);

	const schedule = useCallback((ms: number) => {
		window.clearTimeout(timer.current);
		timer.current = window.setTimeout(() => {
			current.current = null;
			setPeekId(null);
		}, ms);
	}, []);

	const peek = useCallback(
		(moduleId: string, options?: { full?: boolean }) => {
			current.current = moduleId;
			setPeekId(moduleId);
			setFull(!!options?.full);
			if (held.current) window.clearTimeout(timer.current);
			else schedule(PEEK_DURATION);
		},
		[schedule],
	);

	/** Ends the current peek; with an `id`, only if it's still that module's. */
	const endPeek = useCallback((id?: string) => {
		if (id && current.current !== id) return;
		window.clearTimeout(timer.current);
		current.current = null;
		setPeekId(null);
	}, []);

	const hold = useCallback(
		(on: boolean) => {
			held.current = on;
			if (!current.current) return;
			if (on) window.clearTimeout(timer.current);
			else schedule(PEEK_LINGER);
		},
		[schedule],
	);

	useEffect(() => () => window.clearTimeout(timer.current), []);

	const lastKeys = useRef(new Map<string, string | undefined>());
	/** The one that waits. */
	const queued = useRef<string | null>(null);
	// The end of a focus session is an alert of its own: what was held back waits until it's answered.
	const answering = entries.some((e) => e.view.requested && e.view.forceExpanded);
	const keySignature = entries.map((e) => `${e.module.id}=${e.view.activityKey ?? ""}`).join("|");
	// biome-ignore lint/correctness/useExhaustiveDependencies: runs only when an activity key changes, not on every new entries array
	useEffect(() => {
		for (const { module, view } of entries) {
			const seen = lastKeys.current.has(module.id);
			const prev = lastKeys.current.get(module.id);
			lastKeys.current.set(module.id, view.activityKey);
			if (!seen || !view.activityKey || view.activityKey === prev) continue;
			if (peekWaits(view, quiet, answering)) queued.current = module.id;
			else peek(module.id);
		}
	}, [keySignature]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: runs when the quiet ends, with that render's entries
	useEffect(() => {
		const id = queued.current;
		if (quiet || answering || !id) return;
		queued.current = null;
		if (entries.some((e) => e.module.id === id && e.view.activityKey)) peek(id);
	}, [quiet, answering]);

	return { peekId, peekFull: full, peek, endPeek, hold };
}
