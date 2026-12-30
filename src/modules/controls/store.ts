import { providerAction } from "../../core/bridge";
import { createStore } from "../../core/island";
import { CONTROLS_PROVIDER } from "./types";

export type Page = "home" | "bluetooth";

/** The page on screen. */
export const controlsPage = createStore<Page>("home");

/**
 * What the backend is working on and what went wrong last, by the id of the
 * device (or the action's own name). Outside the panel, so
 * connecting survives the island closing meanwhile.
 */
export const busy = createStore<string | null>(null);
export const failure = createStore<{ id: string; code: string } | null>(null);

/** Runs a backend action for `id`, one at a time; resolves to whether it worked. */
export async function act(id: string, action: string, payload?: unknown): Promise<boolean> {
	if (busy.get()) return false;
	busy.set(id);
	failure.set(null);
	try {
		await providerAction(CONTROLS_PROVIDER, action, payload);
		return true;
	} catch (e) {
		failure.set({ id, code: String(e) });
		return false;
	} finally {
		busy.set(null);
	}
}
